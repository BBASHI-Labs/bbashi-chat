import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { adminGate } from "@/lib/admin";
import { AdminSite } from "./AdminSite";
import { site } from "@/lib/site";

export const dynamic = "force-dynamic";
export const generateMetadata = (): Metadata => ({ title: `${site().name} · Admin` });

// The admin site: only through its own address (Cloudflare Access + the secret header Caddy adds there).
export default async function AdminPage() {
  if (!(await adminGate())) notFound();
  return <AdminSite chatUrl={process.env.PUBLIC_URL || ""} />;
}
