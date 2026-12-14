"use client";
import { errText } from "./errText";
import { useState } from "react";

/** The front door, in two steps: the password first (withPassword), then the name on its own screen. */
export function NameForm({ withPassword = false }: { withPassword?: boolean }) {
  const [name, setName] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="gate-form" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      const r = await fetch(withPassword ? "/api/login" : "/api/name", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(withPassword ? { password: pw } : { name }),
      });
      if (r.ok) location.reload(); else { setErr(await errText(r)); setBusy(false); }
    }}>
      {withPassword ? (
        <input id="pw" type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password"
          autoComplete="current-password" aria-label="Password" />
      ) : (
        <input id="name" autoFocus maxLength={32} value={name} onChange={(e) => setName(e.target.value)}
          placeholder="Your name" autoComplete="nickname" aria-label="Your name" />
      )}
      <button className="btn primary big" disabled={(withPassword ? !pw : !name.trim()) || busy}>{withPassword ? "Continue" : "Let me in"}</button>
      <p className="error" role="status">{err}</p>
    </form>
  );
}
