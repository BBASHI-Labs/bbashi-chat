import type { NextConfig } from "next";

// When the dev server is reached through another address (a tunnel, a proxy), that is a
// different origin from 127.0.0.1, so Next's dev-only checks must be told about it:
//   DEV_ORIGINS=dev.example.com npm run dev
const nextConfig: NextConfig = {
  // A self-contained server in .next/standalone, which the Dockerfile runs.
  output: "standalone",
  // No compression here: it holds back the live event stream (/api/events) until a chunk fills, so pages
  // would hear about new messages late. The proxy in front compresses (not the stream).
  compress: false,
  poweredByHeader: false,
  // On every answer: no other site may show the chat inside its own page (and trick people into clicking), files are
  // never guessed to be something else, invite links aren't passed on to other sites, and nothing but the chat itself
  // may ask for the microphone, camera or screen.
  headers: async () => [{ source: "/:path*", headers: [
    { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "same-origin" },
    { key: "Permissions-Policy", value: "microphone=(self), camera=(self), display-capture=(self), geolocation=(), payment=(), usb=()" },
  ] }],
  // The call recorder (lib/recorder.ts) uses LiveKit's native Node client: loaded at run time, not bundled; its
  // platform binary is picked by name at run time, so the standalone build is told to keep it.
  serverExternalPackages: ["@livekit/rtc-node", "@livekit/rtc-ffi-bindings"],
  outputFileTracingIncludes: { "/api/channels/[id]/record": ["./node_modules/@livekit/rtc-ffi-bindings-linux-x64-gnu/**/*"] },
  allowedDevOrigins: process.env.DEV_ORIGINS?.split(",").map((h) => h.trim()) ?? [],
};

export default nextConfig;
