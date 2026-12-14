import type { Metadata, Viewport } from "next";
import "./globals.css";
import { themeBootScript } from "./ui/theme";
import { LegalReader } from "./ui/LegalReader";
import { Tooltips } from "./ui/Tooltips";
import { WELCOME, iconUrl, logoUrl, site, siteScript } from "@/lib/site";
import { loadLook } from "@/lib/sitelook";

// Every page is made when it is asked for: the site's name and who runs it are settings of the running server (lib/site.ts).
export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  loadLook();
  const s = site();
  return {
    title: s.name,
    description: s.welcome || WELCOME,
    appleWebApp: { capable: true, title: s.name, statusBarStyle: "black-translucent" },
    icons: s.logo ? { icon: iconUrl(s), apple: iconUrl(s) } : { icon: { url: "/icon.svg", type: "image/svg+xml" }, apple: "/apple-icon.png" },
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f4f4f2" }, { media: "(prefers-color-scheme: dark)", color: "#17181a" }],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  loadLook();
  const s = site();
  return (
    <html lang="en" suppressHydrationWarning {...(s.logo ? { "data-logo": s.ink ? "ink" : "pic", style: { "--site-logo": `url(${logoUrl(s.logo)})` } as React.CSSProperties } : {})}>
      <head><script dangerouslySetInnerHTML={{ __html: siteScript() }} /><script dangerouslySetInnerHTML={{ __html: themeBootScript }} /></head>
      <body>{children}<LegalReader /><Tooltips /></body>
    </html>
  );
}
