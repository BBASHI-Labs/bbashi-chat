import type { MetadataRoute } from "next";
import { WELCOME, iconUrl, site } from "@/lib/site";
import { loadLook } from "@/lib/sitelook";

export const dynamic = "force-dynamic";   // the name is a setting

// Lets people "install" it: Add to Home Screen (phones), Install app (Chrome/Edge on Windows and Mac),
// Add to Dock (Safari on Mac). It then opens in its own window like a normal app.
export default function manifest(): MetadataRoute.Manifest {
  loadLook();
  const s = site();
  return {
    name: s.name,
    short_name: s.name,
    description: s.welcome || WELCOME,
    start_url: "/",
    display: "standalone",
    background_color: "#141416",
    theme_color: "#141416",
    icons: s.logo ? [
      { src: iconUrl(s), sizes: "512x512", purpose: "any" },
      { src: iconUrl(s), sizes: "512x512", purpose: "maskable" },   // drawn with room around it (ui/SiteLook.tsx)
    ] : [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },   // the mark sits in the safe circle
    ],
  };
}
