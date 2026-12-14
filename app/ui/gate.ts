"use client";
// Mic sensitivity: a noise gate on your microphone. Below the level you set in Settings, what's sent is
// silence (so keyboard clicks and room hum stay home); above it, your voice passes. It runs on the
// browser's audio thread, so it keeps working while the tab is in the background (e.g. in a game).
import type { Track, TrackProcessor, AudioProcessorOptions } from "livekit-client";

// Slider 0..100: 0 = off (always open); otherwise -70 dB (very sensitive) up to -20 dB (only loud speech).
export const gateDb = (s: number) => -70 + s * 0.5;
export const dbOf = (rms: number) => (rms > 0 ? 20 * Math.log10(rms) : -100);
export const loadSensitivity = () => { try { return Math.max(0, Math.min(100, Number(localStorage.getItem("lvc:gate")) || 0)); } catch { return 0; } };
export const saveSensitivity = (s: number) => { try { localStorage.setItem("lvc:gate", String(s)); } catch {} };

const WORKLET = `
class Gate extends AudioWorkletProcessor {
  constructor() {
    super(); this.th = 0; this.hold = 0; this.g = 1; this.open = true; this.n = 0; this.lvl = 0;
    this.port.onmessage = (e) => { this.th = e.data.threshold; };
  }
  process(inputs, outputs) {
    const inp = inputs[0], out = outputs[0];
    if (!inp || !inp[0]) return true;
    const a = inp[0]; let s = 0;
    for (let k = 0; k < a.length; k++) s += a[k] * a[k];
    const rms = Math.sqrt(s / a.length);
    this.lvl = Math.max(rms, this.lvl * 0.93);
    if (this.th <= 0 || rms >= this.th) { this.open = true; this.hold = sampleRate * 0.4; }   // stay open 0.4 s after the voice drops
    else if (this.hold > 0) this.hold -= a.length; else this.open = false;
    const target = this.open ? 1 : 0, g0 = this.g;
    const g1 = g0 + Math.max(-0.03, Math.min(0.25, target - g0));   // quick to open, gentle to close (no clicks)
    for (let c = 0; c < out.length; c++) {
      const x = inp[c] || a, y = out[c];
      for (let k = 0; k < y.length; k++) y[k] = x[k] * (g0 + (g1 - g0) * k / y.length);
    }
    this.g = g1;
    if (++this.n % 8 === 0) this.port.postMessage({ level: this.lvl, open: this.open });
    return true;
  }
}
registerProcessor("lvc-gate", Gate);`;

const loaded = new WeakSet<AudioContext>();

export type Gate = TrackProcessor<Track.Kind.Audio, AudioProcessorOptions> & {
  setSensitivity(s: number): void;
  setNoise(on: boolean): void;   // noise removal (RNNoise) before the gate
  level(): number;   // recent peak of your mic, before the gate (0..1)
  open(): boolean;   // is your voice passing right now
};

// Noise removal: RNNoise (a small speech-cleaning neural network, the open counterpart of Discord's Krisp) in
// its own audio worklet, from /noise/ (scripts/copy-noise.mjs). Removes crunching, sipping, keys, fans before
// anything is sent. It runs in its own 48 kHz audio engine (what RNNoise is made for).
export const loadNoise = () => { try { return localStorage.getItem("lvc:noise") !== "0"; } catch { return true; } };
export const saveNoise = (on: boolean) => { try { localStorage.setItem("lvc:noise", on ? "1" : "0"); } catch {} };
let rnWasm: Promise<ArrayBuffer> | null = null;
const rnLoaded = new WeakSet<AudioContext>();
async function rnnoiseNode(ctx: AudioContext): Promise<AudioWorkletNode | null> {
  if (ctx.sampleRate !== 48000) return null;
  const lib = await import("@sapphi-red/web-noise-suppressor");
  rnWasm ??= lib.loadRnnoise({ url: "/noise/rnnoise.wasm", simdUrl: "/noise/rnnoise_simd.wasm" });
  const wasmBinary = await rnWasm;
  if (!rnLoaded.has(ctx)) { await ctx.audioWorklet.addModule("/noise/rnnoise-worklet.js"); rnLoaded.add(ctx); }
  return new lib.RnnoiseWorkletNode(ctx, { maxChannels: 1, wasmBinary });
}

export function makeGate(initial: number, noiseOn = true): Gate {
  let sens = initial, lvl = 0, isOpen = true, noise = noiseOn;
  let src: MediaStreamAudioSourceNode | null = null, node: AudioWorkletNode | null = null, dest: MediaStreamAudioDestinationNode | null = null;
  let rn: AudioWorkletNode | null = null, own: AudioContext | null = null;
  const wire = () => {   // mic -> (noise removal) -> gate -> out
    if (!src || !node) return;
    src.disconnect(); rn?.disconnect();
    if (noise && rn) { src.connect(rn); rn.connect(node); } else src.connect(node);
  };
  const th = () => (sens <= 0 ? 0 : Math.pow(10, gateDb(sens) / 20));
  const g: Gate = {
    name: "lvc-gate",
    async init({ track }) {
      // our own 48 kHz audio engine (RNNoise needs 48 kHz; many computers run 44.1): the browser converts the mic for it
      const ctx = (own ??= new AudioContext({ sampleRate: 48000, latencyHint: "interactive" }));
      if (!loaded.has(ctx)) {
        const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
        try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
        loaded.add(ctx);
      }
      if (ctx.state === "suspended") await ctx.resume().catch(() => {});
      src = ctx.createMediaStreamSource(new MediaStream([track]));
      node = new AudioWorkletNode(ctx, "lvc-gate", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      dest = ctx.createMediaStreamDestination();
      node.port.onmessage = (e) => { lvl = e.data.level; isOpen = e.data.open; };
      node.port.postMessage({ threshold: th() });
      node.connect(dest);
      try { rn = await rnnoiseNode(ctx); } catch { rn = null; }   // noise removal unavailable: carry on without it
      wire();
      g.processedTrack = dest.stream.getAudioTracks()[0];
    },
    async restart(opts) { await g.destroy(); await g.init(opts); },
    async destroy() {
      src?.disconnect(); node?.disconnect(); node?.port.close();
      rn?.disconnect(); (rn as unknown as { destroy?: () => void } | null)?.destroy?.();
      src = null; node = null; dest = null; rn = null; lvl = 0; isOpen = true;
    },
    setSensitivity(s) { sens = s; node?.port.postMessage({ threshold: th() }); },
    setNoise(on) { noise = on; wire(); },
    level: () => lvl,
    open: () => isOpen,
  };
  return g;
}
