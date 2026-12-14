"use client";
import { useState } from "react";
import { errText } from "./errText";
import { TERMS_VERSION } from "@/lib/terms";

/** The guest's code: six digits, then into their room. */
export function GuestForm({ token }: { token: string }) {
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const digits = code.replace(/\D/g, "").slice(0, 6);
  return (
    <form className="gate-form" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setErr("");
      const r = await fetch("/api/guest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, code: digits }) });
      if (r.ok) { try { localStorage.setItem("lvc:termsV", String(TERMS_VERSION)); } catch {} location.href = "/"; return; }
      setErr(await errText(r)); setBusy(false);
    }}>
      <input className="guest-code" autoFocus inputMode="numeric" autoComplete="one-time-code" value={digits.length > 3 ? digits.slice(0, 3) + " " + digits.slice(3) : digits}
        onChange={(e) => setCode(e.target.value)} placeholder="000 000" aria-label="Your 6-digit code" />
      <button className="btn primary big" disabled={digits.length !== 6 || busy}>Enter the room</button>
      <p className="error" role="status">{err}</p>
    </form>
  );
}
