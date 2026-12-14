"use client";
// The admin site: overview numbers, everyone with an account (block / remove), every channel, reports.
import { useCallback, useEffect, useState } from "react";
import type { Overview, Person } from "@/lib/admin";
import { errText } from "../ui/errText";
import { Icon } from "../ui/icons";
import { site as settings } from "@/lib/site";

type Tab = "overview" | "people" | "channels" | "reports";
type Owner = {
  channels: { id: number; name: string; kind: "public" | "private"; house: boolean; owner: string | null; people: number | null; messages: number; last: number | null }[];
  reports: { id: number; channel: number; channelName: string | null; by: string; reason: string | null; at: number; done: number | null;
    message: { id: number; author: string; text: string | null; file: string | null } | null }[];
};
const VIA: Record<string, string> = { password: "Name + password", passkey: "Passkey", email: "Email", discord: "Discord", google: "Google", microsoft: "Microsoft", apple: "Apple" };
const ago = (t: number | null) => {
  if (!t) return "never";
  const m = (Date.now() - t) / 60000;
  return m < 60 ? "within the hour" : m < 1440 ? `${Math.floor(m / 60)} h ago` : m < 2880 ? "yesterday" : m < 43200 ? `${Math.floor(m / 1440)} days ago` : new Date(t).toLocaleDateString([], { day: "numeric", month: "short" });
};
const date = (t: number) => new Date(t).toLocaleDateString([], { day: "numeric", month: "short" });
const hrs = (s: number) => (s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(s < 36000 ? 1 : 0)} h`);

export function AdminSite({ chatUrl }: { chatUrl: string }) {
  const [tab, setTabNow] = useState<Tab>("overview");
  const [site, setSite] = useState<{ overview: Overview; people: Person[] } | null>(null);
  const [own, setOwn] = useState<Owner | null>(null);
  const [err, setErr] = useState("");
  const [sure, setSure] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"all" | "week" | "blocked">("all");
  useEffect(() => { const h = location.hash.slice(1) as Tab; if (["overview", "people", "channels", "reports"].includes(h)) setTabNow(h); }, []);
  const setTab = (t: Tab) => { setTabNow(t); history.replaceState(null, "", "#" + t); };
  const load = useCallback(async () => {
    const [a, b] = await Promise.all([fetch("/api/admin/site"), fetch("/api/admin")]);
    if (a.ok) setSite(await a.json()); else setErr(await errText(a));
    if (b.ok) setOwn(await b.json());
  }, []);
  useEffect(() => { void load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);
  const act = async (body: object) => {
    setErr(""); setSure(null);
    const r = await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) setErr(await errText(r));
    await load();
  };
  const o = site?.overview;
  const openReports = own?.reports.filter((r) => !r.done) ?? [];
  const week = Date.now() - 7 * 86400_000;
  const list = (site?.people ?? []).filter((p) => (!q || p.name.toLowerCase().includes(q.toLowerCase()))
    && (only === "all" || (only === "week" && (p.lastOn ?? 0) > week) || (only === "blocked" && p.blocked)));
  const chat = (id?: number) => `${chatUrl}${id ? `/?c=${id}` : "/"}`;

  return (
    <div className="admin">
      <header className="admin-top">
        <b>{settings().name} · Admin</b>
        <span className="admin-lock"><Icon name="lock" size={13} /> only you</span>
        <nav>
          {(["overview", "people", "channels", "reports"] as Tab[]).map((t) => (
            <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}
              {t === "reports" && openReports.length > 0 && <span className="badge">{openReports.length}</span>}</button>))}
        </nav>
      </header>
      <main className="admin-main">
        {err && <p className="error" role="status">{err}</p>}
        {!site && !err && <p className="muted">Loading…</p>}

        {o && tab === "overview" && <>
          <div className="tiles">
            <Tile label="People with accounts" big={o.accounts} small={o.newThisWeek ? `+${o.newThisWeek} this week` : "none new this week"} />
            <Tile label="On this week" big={o.onThisWeek} small={`of ${o.accounts} accounts${o.guestsThisWeek ? `, plus ${o.guestsThisWeek} guest${o.guestsThisWeek === 1 ? "" : "s"}` : ""}`} />
            <Tile label="Messages this week" big={o.messagesThisWeek} small={`last week ${o.messagesLastWeek}`} />
            <Tile label="Voice this week" big={hrs(o.voiceThisWeekS)} small={`${hrs(o.voiceAllS)} in all`} />
          </div>
          <div className="cards">
            <Card title="New accounts per week"><Bars vals={o.weeks.map((w) => w.newAccounts)} labels={o.weeks.map((w) => date(w.start))} unit=" new" /></Card>
            <Card title="People on per week"><Bars vals={o.weeks.map((w) => w.people)} labels={o.weeks.map((w) => date(w.start))} unit=" people" /></Card>
            <Card title="Busiest channels (messages, last 30 days)">
              {o.channels.length ? o.channels.map((c) => (
                <div key={c.name} className="hb" title={`${c.name}: ${c.messages} messages`}><span>{c.kind === "private" && <Icon name="lock" size={11} />} {c.name}</span>
                  <div><i style={{ width: `${(c.messages / o.channels[0].messages) * 100}%` }} /></div><b>{c.messages}</b></div>))
                : <p className="muted">No messages yet.</p>}
            </Card>
            <Card title="Busiest hours (messages by hour, last 30 days)"><Bars vals={o.hours} labels={o.hours.map((_, h) => `${h}:00`)} unit=" messages" every={4} /></Card>
          </div>
          <p className="muted small">Weeks start on Monday. Voice per week counts from 28 November 2026 on. Point at a bar for its number.</p>
        </>}

        {site && tab === "people" && <>
          <div className="search">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find someone" aria-label="Find someone" />
            <div className="chips">{([["all", "Everyone"], ["week", "On this week"], ["blocked", "Blocked"]] as const).map(([k, l]) => (
              <button key={k} className={only === k ? "on" : ""} onClick={() => setOnly(k)}>{l}</button>))}</div>
          </div>
          <table className="people">
            <thead><tr><th>Name</th><th>Joined</th><th>Signed up with</th><th>Last on</th><th>Rank</th><th>Voice</th><th>Messages</th><th /></tr></thead>
            <tbody>{list.map((p) => (
              <tr key={p.id} className={p.blocked ? "blocked" : ""}>
                <td><b>{p.name}</b></td><td data-l="Joined">{date(p.created)}</td><td data-l="Signed up with">{p.via ? VIA[p.via] ?? p.via : "–"}</td>
                <td data-l="Last on">{ago(p.lastOn)}</td><td data-l="Rank">{p.rank} · {p.rankLevel + 1}</td><td data-l="Voice">{hrs(p.voiceS)}</td><td data-l="Messages">{p.messages}</td>
                <td className="acts">{p.owner ? <span className="muted small">you</span>
                  : p.blocked ? <><span className="tag bad">Blocked</span><button className="btn" onClick={() => void act({ unblock: p.id })}>Unblock</button></>
                  : sure === "block:" + p.id ? <span className="confirm">Block {p.name}? Signed out at once, can&apos;t sign in again.
                      <button className="btn danger" onClick={() => void act({ block: p.id })}>Block</button><button className="link" onClick={() => setSure(null)}>Cancel</button></span>
                  : sure === "remove:" + p.id ? <span className="confirm">Remove {p.name}&apos;s account for good?
                      <button className="btn danger" onClick={() => void act({ remove: p.id })}>Remove</button><button className="link" onClick={() => setSure(null)}>Cancel</button></span>
                  : <><button className="btn" onClick={() => setSure("block:" + p.id)}>Block</button><button className="btn ghost" onClick={() => setSure("remove:" + p.id)}>Remove</button></>}
                </td>
              </tr>))}
              {!list.length && <tr><td colSpan={8} className="muted">Nobody here.</td></tr>}
            </tbody>
          </table>
          <p className="muted small"><b>Block</b>: signed out everywhere and out of any call; they can&apos;t sign in again or use the name as a guest (messages stay; undo any time).
            <b> Remove</b>: deletes the account (rank, settings, sign-ins); their own channels go to you; messages stay. Someone who knows the site password can still come in as a guest under a new name: change the site password if that happens.</p>
        </>}

        {own && tab === "channels" && <table className="people">
          <thead><tr><th>Channel</th><th>Kind</th><th>Owner</th><th>People</th><th>Messages</th><th>Last message</th><th /></tr></thead>
          <tbody>{own.channels.map((c) => (
            <tr key={c.id}><td><b>{c.kind === "private" && <Icon name="lock" size={12} />} {c.name}</b></td>
              <td data-l="Kind">{c.house ? "The site's own" : c.kind === "private" ? "Private" : "Community"}</td><td data-l="Owner">{c.owner ?? "you"}</td>
              <td data-l="People">{c.people ?? "everyone"}</td><td data-l="Messages">{c.messages}</td><td data-l="Last message">{ago(c.last)}</td>
              <td className="acts"><a className="btn" href={chat(c.id)} target="_blank" rel="noreferrer">Look in chat</a>
                {sure === "ch:" + c.id ? <span className="confirm">Delete #{c.name} and all its messages?
                    <button className="btn danger" onClick={() => void act({ deleteChannel: c.id })}>Delete</button><button className="link" onClick={() => setSure(null)}>Cancel</button></span>
                  : <button className="btn ghost" onClick={() => setSure("ch:" + c.id)}>Delete</button>}</td></tr>))}
          </tbody></table>}

        {own && tab === "reports" && <>
          {!openReports.length && <p className="muted">Nothing reported. People report a message with the flag next to it.</p>}
          <ul className="reports">{openReports.map((r) => (
            <li key={r.id}>
              <div className="rep-msg">{r.message?.text != null || r.message?.file ? <><b>{r.message!.author}</b> {r.message!.text}{r.message!.file && <em> [{r.message!.file}]</em>}</> : <em>Message already deleted</em>}</div>
              <small>in {r.channelName ? `#${r.channelName}` : "a deleted channel"} · reported by {r.by} {ago(r.at)}{r.reason ? <>: “{r.reason}”</> : ""}</small>
              <div className="rep-actions">
                {r.channelName && <a className="btn" href={chat(r.channel)} target="_blank" rel="noreferrer">Look in chat</a>}
                {r.message?.text != null && (sure === "msg:" + r.id
                  ? <span className="confirm">Delete it? <button className="btn danger" onClick={() => void act({ deleteMessage: r.message!.id, report: r.id })}>Delete</button><button className="link" onClick={() => setSure(null)}>Keep</button></span>
                  : <button className="btn ghost" onClick={() => setSure("msg:" + r.id)}>Delete message</button>)}
                <button className="btn" onClick={() => void act({ report: r.id })}>Done</button>
              </div>
            </li>))}</ul>
        </>}
      </main>
    </div>
  );
}

function Tile({ label, big, small }: { label: string; big: number | string; small: string }) {
  return <div className="stat"><small>{label}</small><b>{big}</b><em>{small}</em></div>;
}
function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="card"><h3>{title}</h3>{children}</div>;
}
/** One series of bars; its number shows on hover (and in the title for screen readers). */
function Bars({ vals, labels, unit = "", every = 1 }: { vals: number[]; labels: string[]; unit?: string; every?: number }) {
  const w = 560, h = 170, m = Math.max(1, ...vals), n = vals.length, gap = 2, bw = (w - 40) / n - gap;
  const [hi, setHi] = useState<number | null>(null);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="chart" role="img" aria-label={labels.map((l, i) => `${l}: ${vals[i]}${unit}`).join(", ")} onPointerLeave={() => setHi(null)}>
      {[0, 0.5, 1].map((f) => <g key={f} className="grid"><line x1={40} x2={w} y1={h - 20 - (h - 30) * f} y2={h - 20 - (h - 30) * f} /><text x={34} y={h - 16 - (h - 30) * f} textAnchor="end">{Math.round(m * f)}</text></g>)}
      {vals.map((v, i) => {
        const bh = ((h - 30) * v) / m, x = 40 + i * (bw + gap);
        return <g key={i} onPointerEnter={() => setHi(i)}>
          <rect className={"bar" + (hi === i ? " hi" : "")} x={x} y={h - 20 - bh} width={bw} height={bh} rx={3} />
          <rect x={x} y={0} width={bw + gap} height={h - 20} fill="transparent"><title>{`${labels[i]}: ${v}${unit}`}</title></rect>
          {i % every === 0 && <text className="tick" x={x + bw / 2} y={h - 5} textAnchor="middle">{labels[i]}</text>}
        </g>;
      })}
      {hi !== null && <text className="tip" x={Math.min(w - 60, Math.max(60, 40 + hi * (bw + gap) + bw / 2))} y={12} textAnchor="middle">{labels[hi]}: {vals[hi]}{unit}</text>}
    </svg>
  );
}
