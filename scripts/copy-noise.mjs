// Noise removal (RNNoise, via @sapphi-red/web-noise-suppressor, MIT): its audio worklet and WebAssembly
// are served as plain files from /noise/ (loaded only when someone joins voice). Runs before dev and build.
import { copyFileSync, mkdirSync } from "node:fs";
const from = "node_modules/@sapphi-red/web-noise-suppressor/dist/", to = "public/noise/";
mkdirSync(to, { recursive: true });
for (const [a, b] of [["rnnoise/workletProcessor.js", "rnnoise-worklet.js"], ["rnnoise.wasm", "rnnoise.wasm"], ["rnnoise_simd.wasm", "rnnoise_simd.wasm"]])
  copyFileSync(from + a, to + b);
