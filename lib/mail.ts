// Sending email (sign-in links) through any mail server with STARTTLS: SMTP_HOST, SMTP_PORT (587), SMTP_USER,
// SMTP_PASS, MAIL_FROM (default: the site's name and SMTP_USER). Without them (dev), the link is
// printed to the server log instead, and handed back to the page so tests can follow it.
import nodemailer, { type Transporter } from "nodemailer";
import { site } from "./site";

export const mailReady = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
const devMode = () => process.env.NODE_ENV !== "production";

let t: Transporter | undefined;
const transport = () => (t ??= nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: false, requireTLS: true,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
}));

/** Sends the link; returns it too when there's no mail set up on dev (else null). Throws when mail can't go out. */
export async function sendLink(to: string, subject: string, intro: string, button: string, link: string): Promise<string | null> {
  if (!mailReady()) {
    if (devMode()) { console.log(`[mail to ${to}] ${subject}: ${link}`); return link; }
    throw new Error("Email isn't set up yet.");
  }
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  await transport().sendMail({
    from: process.env.MAIL_FROM || { name: site().name, address: process.env.SMTP_USER! },
    to, subject,
    text: `${intro}\n\n${button}: ${link}\n\nThe link works once, for 15 minutes. If you didn't ask for it, ignore this email.\n\n${site().name}`,
    html: `<div style="font:15px/1.5 system-ui,sans-serif;color:#1c1c1e;max-width:440px;margin:24px auto;padding:0 16px">
<p style="font-weight:700;font-size:18px;margin:0 0 12px">${esc(site().name)}</p><p>${esc(intro)}</p>
<p style="margin:24px 0"><a href="${esc(link)}" style="background:#4b6bfb;color:#fff;text-decoration:none;padding:11px 20px;border-radius:9px;font-weight:600;display:inline-block">${esc(button)}</a></p>
<p style="color:#6a6a70;font-size:13px">The link works once, for 15 minutes. If you didn't ask for it, ignore this email.</p></div>`,
  });
  return null;
}
