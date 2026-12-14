"use client";
import { useState } from "react";
import { site } from "@/lib/site";

export function EmailLink({ t }: { t: string }) {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="gate-form">
      <p className="lead">{t ? "One more click and you're in." : "This link is missing its code."}</p>
      {t && <button className="btn primary big" autoFocus disabled={busy} onClick={async () => {
        setBusy(true);
        const r = await fetch("/api/account/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ step: "finish", t }) });
        if (r.ok) { const j = await r.json().catch(() => ({})); location.replace(j.reset ? "/?reset=1" : "/"); } else { setErr(await r.text()); setBusy(false); }
      }}>Continue</button>}
      <p className="error" role="status">{err}</p>
      {err && <a className="link" href="/">Back to {site().name}</a>}
    </div>
  );
}
