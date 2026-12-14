"use client";
// The channel's text chat: messages, links, pictures and files; drop, paste or attach to share.
import { errText } from "./errText";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Message, RecLine } from "@/lib/db";
import { REACTIONS } from "@/lib/reactions";
import { onlyEmoji, splitEmoji } from "@/lib/emoji";
import { Emo, EmojiPicker } from "./emoji";
import { Avatar, Icon } from "./icons";

type Upload = { key: number; name: string; pct: number; error?: string };

const fmtSize = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
const fmtTime = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
function fmtDay(t: number) {
  const d = new Date(t), today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
}

/** Links clickable, and @names / @here shown as mentions. */
function Linked({ text, names }: { text: string; names: Set<string> }) {
  const parts = text.split(/(https?:\/\/[^\s<]+[^\s<.,:;"')\]!?])/g);
  return <>{parts.map((p, i) => i % 2 ? <a key={i} href={p} target="_blank" rel="noreferrer noopener">{p}</a> : <Mentions key={i} text={p} names={names} />)}</>;
}
function Mentions({ text, names }: { text: string; names: Set<string> }) {
  const bits = text.split(/(@[\p{L}\p{N}_.\-]+)/u);
  return <>{bits.map((b, i) => i % 2 && (b.toLowerCase() === "@here" || names.has(b.slice(1).toLowerCase()))
    ? <span key={i} className="mention">{b}</span> : <Emojis key={i} text={b} />)}</>;
}
/** Emoji drawn (animated), :name: as ours. */
function Emojis({ text, size = 22 }: { text: string; size?: number }) {
  const bits = splitEmoji(text);
  return <>{bits.map((b, i) => (i % 2 ? <Emo key={i} e={b} size={size} /> : <Fragment key={i}>{b}</Fragment>))}</>;
}
/** Does this message call on `me`: @me, @here, or a reply to something I wrote? */
export function mentionsMe(m: Message, me: string) {
  if (m.author === me) return false;
  const t = m.text.toLowerCase(), n = me.toLowerCase();
  return t.includes("@here") || new RegExp(`(^|[^\\p{L}\\p{N}_.-])@${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_])`, "u").test(t) || m.replyTo?.author === me;
}

const isImage = (f: Message["file"]) => !!f && /^image\/(png|jpeg|gif|webp|avif)$/.test(f.type);
type Pic = NonNullable<Message["file"]>;

// A picture from the chat, big, inside the app: arrows (or ← →) for the channel's other pictures,
// Escape or a click beside it to close.
function Viewer({ pics, start, onClose }: { pics: Pic[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const f = pics[i];
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
      else if (e.key === "ArrowRight") setI((x) => Math.min(pics.length - 1, x + 1));
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose, pics.length]);
  if (!f) return null;
  return (
    <div className="viewer" role="dialog" aria-label={f.name} onClick={(e) => { if (e.target === e.currentTarget || (e.target as Element).classList.contains("stagepic")) onClose(); }}>
      <header>
        <span>{f.name}{pics.length > 1 ? ` · ${i + 1} of ${pics.length}` : ""}</span>
        <a className="icon-btn" href={`/api/files/${f.id}?download`} download={f.name} title="Download" aria-label="Download"><Icon name="download" /></a>
        <button className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close"><Icon name="x" /></button>
      </header>
      <div className="stagepic">
        <img src={`/api/files/${f.id}`} alt={f.name} />
        {i > 0 && <button className="icon-btn nav prev" onClick={() => setI(i - 1)} aria-label="Previous picture"><Icon name="left" /></button>}
        {i < pics.length - 1 && <button className="icon-btn nav next" onClick={() => setI(i + 1)} aria-label="Next picture"><Icon name="right" /></button>}
      </div>
    </div>
  );
}

function FileView({ f, onOpen }: { f: Pic; onOpen: (f: Pic) => void }) {
  const url = `/api/files/${f.id}`;
  if (isImage(f))
    return (
      <a className="att-link" href={url} title="Open the picture" onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); onOpen(f); }}>
        <img className="att-img" src={url} alt={f.name} loading="lazy" />
      </a>
    );
  if (/^video\/(mp4|webm)$/.test(f.type)) return <video className="att-img" src={url} controls preload="metadata" />;
  if (/^audio\//.test(f.type)) return <audio src={url} controls preload="none" />;
  return (
    <a className="att-file" href={`${url}?download`} download={f.name}>
      <Icon name="file" size={22} /><span><b>{f.name}</b><small>{fmtSize(f.size)}</small></span>
    </a>
  );
}

// A call recording: the sound, then who said what (click a line to hear it), downloads, and when it goes.
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function RecView({ rec, file, mine, onDelete }: { rec: NonNullable<Message["rec"]>; file: Message["file"]; mine: boolean; onDelete: () => void }) {
  const [lines, setLines] = useState<RecLine[] | null>(null);
  const [all, setAll] = useState(false);
  const [now, setNow] = useState(-1);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (rec.status !== "done") return;
    let gone = false;
    void fetch(`/api/recordings/${rec.id}`).then((r) => (r.ok ? r.json() : { lines: null })).then((d) => { if (!gone) setLines(d.lines); }).catch(() => {});
    return () => { gone = true; };
  }, [rec.id, rec.status]);
  const play = (t: number) => { const a = audio.current; if (!a) return; a.currentTime = t; void a.play(); };
  const shown = lines ? (all ? lines : lines.slice(0, 4)) : [];
  const until = new Date(rec.expires).toLocaleDateString(undefined, { day: "numeric", month: "long" });
  return (
    <div className="recording">
      <div className="rec-head"><b>Recording</b>· {clock(rec.duration)}</div>
      {file ? <audio ref={audio} src={`/api/files/${file.id}`} controls preload="metadata"
        onTimeUpdate={(e) => { const t = e.currentTarget.currentTime; setNow(lines ? lines.findLastIndex((l) => l.t <= t + 0.05) : -1); }} />
        : rec.status === "failed" ? <div className="wait">The sound file couldn&apos;t be made yet. The voices are kept and it is tried again.</div>
        : <div className="wait saving"><span className="spinner small" aria-hidden="true" />Saving the recording… Nothing is lost: the sound appears here in a moment{rec.duration > 1200 ? " (about a minute for a long call)" : ""}.</div>}
      {!file ? null : rec.status === "saving" || rec.status === "transcribing"
        ? <div className="wait"><span className="spinner small" aria-hidden="true" />Writing down who said what…</div>
        : rec.status === "failed" ? <div className="wait">The transcript couldn&apos;t be made this time.</div>
        : lines && lines.length === 0 ? <div className="wait">Nothing was said that could be written down.</div>
        : lines && <div className={"tr" + (all ? " long" : "")}>
            {shown.map((l, i) => <button key={i} className={i === now ? "now" : undefined} onClick={() => play(l.t)} title="Play from here">
              <time>{clock(l.t)}</time><b>{l.name}</b>{l.text}</button>)}
          </div>}
      <div className="rec-acts">
        {lines && lines.length > 4 && <button className="btn" onClick={() => setAll(!all)}>{all ? "Show less" : `Show whole transcript (${lines.length} lines)`}</button>}
        {file && <a className="btn" href={`/api/files/${file.id}?download`} download={file.name}><Icon name="download" size={14} />Sound</a>}
        {lines && lines.length > 0 && <a className="btn" href={`/api/recordings/${rec.id}?text`}><Icon name="download" size={14} />Text</a>}
        {mine && file && <button className="btn" onClick={onDelete}><Icon name="trash" size={14} />Delete</button>}
        <small>Deleted by itself on {until}</small>
      </div>
    </div>
  );
}

export function Chat({ channelId, channelName, messages, onOlder, hasOlder, canWrite = true, watching = false, me, names = [] }: {
  watching?: boolean;   // the site owner looking into a private channel: reads only
  channelId: number; channelName: string; messages: Message[]; onOlder: () => Promise<void>; hasOlder: boolean;
  me: string; names?: string[];   // you, and the people here (for @ suggestions)
  /** false: the channel's chat is turned off (old messages still show). */
  canWrite?: boolean;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [viewing, setViewing] = useState<string | null>(null);   // the picture open in the viewer
  const stick = useRef(true);
  const [text, setText] = useState("");
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [drag, setDrag] = useState(false);
  const [err, setErr] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  const [picking, setPicking] = useState<number | null>(null);   // reaction picker open on this message
  const [fullPick, setFullPickId] = useState<number | "box" | null>(null);
  const [pickAt, setPickAt] = useState<React.CSSProperties>({});
  // The big picker floats over the page (the message list would cut it off): above the message if it's low on the screen.
  const setFullPick = (id: number | "box" | null) => {
    if (typeof id === "number") {
      const r = document.getElementById(`msg-${id}`)?.getBoundingClientRect();
      if (r) setPickAt(r.top > innerHeight / 2 ? { bottom: innerHeight - r.top + 4, right: Math.max(8, innerWidth - r.right + 12) } : { top: r.top + 30, right: Math.max(8, innerWidth - r.right + 12) });
    }
    setFullPickId(id);
  };   // the big emoji picker: for a message's reaction, or the message box
  const [sure, setSure] = useState<number | null>(null);         // "Delete?" asked on this message
  const [reporting, setReporting] = useState<{ id: number; reason: string } | null>(null);   // "Report to the site owner" asked on this message
  const [sheet, setSheet] = useState<Message | null>(null);      // phone: long-press actions
  const [flash, setFlash] = useState<number | null>(null);
  const [sugg, setSugg] = useState<{ q: string; hi: number } | null>(null);   // @ suggestions while typing
  const nameSet = new Set([...names, ...messages.map((m) => m.author)].map((n) => n.toLowerCase()));
  const people = [...new Set([...names, ...messages.map((m) => m.author)])].filter((n) => n !== me);
  const matches = sugg ? [...people.filter((n) => n.toLowerCase().startsWith(sugg.q.toLowerCase())), ...("here".startsWith(sugg.q.toLowerCase()) ? ["here"] : [])].slice(0, 6) : [];
  const api = (url: string, method: string, body?: unknown) => fetch(url, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined })
    .then(async (r) => { if (!r.ok) setErr(await errText(r)); return r.ok; });
  const msgUrl = (id: number) => `/api/channels/${channelId}/messages/${id}`;
  const react = (id: number, emoji: string) => { setPicking(null); setSheet(null); setFullPick(null); void api(msgUrl(id), "POST", { emoji }); };
  const insert = (e: string, sticker: boolean) => {
    if (sticker) { setFullPick(null); void sendText(e); return; }   // a sticker goes on its own, straight away
    const el = box.current, caret = el?.selectionStart ?? text.length, pre = text.slice(0, caret), add = (pre && !/\s$/.test(pre) && e.startsWith(":") ? " " : "") + e;
    setText(pre + add + text.slice(caret));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(caret + add.length, caret + add.length); });
  };
  const saveEdit = async () => { if (!editing) return; const ok = await api(msgUrl(editing.id), "PATCH", { text: editing.text }); if (ok) setEditing(null); };
  const remove = (id: number) => { setSure(null); setSheet(null); void api(msgUrl(id), "DELETE"); };
  const report = async () => {
    if (!reporting) return;
    const ok = await api(msgUrl(reporting.id) + "/report", "POST", { reason: reporting.reason });
    setReporting(null); setSheet(null);
    if (ok) { setErr(""); setReported(true); setTimeout(() => setReported(false), 3000); }
  };
  const [reported, setReported] = useState(false);
  const jump = (id: number) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" }); setFlash(id); setTimeout(() => setFlash(null), 1600);
  };
  const pickName = (n: string) => {
    const el = box.current; if (!el) return;
    const caret = el.selectionStart ?? text.length, before = text.slice(0, caret).replace(/@[\p{L}\p{N}_.\-]*$/u, `@${n} `);
    setText(before + text.slice(caret)); setSugg(null);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(before.length, before.length); });
  };
  const longPress = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Stay at the bottom while new messages come in, unless they scrolled up to read.
  useLayoutEffect(() => { const el = list.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [messages]);
  useEffect(() => { stick.current = true; setText(""); setErr(""); setReplyTo(null); setEditing(null); setSugg(null); }, [channelId]);
  useEffect(() => {
    if (picking === null && sure === null) return;
    const out = (e: PointerEvent) => { if (!(e.target as Element).closest?.(".msg-tools, .react-pick")) { setPicking(null); setSure(null); } };
    addEventListener("pointerdown", out);
    return () => removeEventListener("pointerdown", out);
  }, [picking, sure]);
  useEffect(() => { if (!text && box.current) box.current.style.height = "auto"; }, [text]);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { if (stick.current) el.scrollTop = el.scrollHeight; });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const onScroll = async () => {
    const el = list.current!;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    if (el.scrollTop < 60 && hasOlder) {
      const h = el.scrollHeight;
      await onOlder();
      requestAnimationFrame(() => { el.scrollTop += el.scrollHeight - h; });
    }
  };

  const send = () => { const t = text.trim(); if (t) { setText(""); void sendText(t); } };
  const sendText = async (t: string) => {
    const to = replyTo;
    setReplyTo(null); setSugg(null); stick.current = true;
    const r = await fetch(`/api/channels/${channelId}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: t, replyTo: to?.id }) });
    if (!r.ok) { setText((x) => x || t); setReplyTo(to); setErr(await errText(r)); } else setErr("");
  };

  const upload = useCallback((files: FileList | File[]) => {
    for (const f of Array.from(files)) {
      const key = Math.random();
      setUploads((u) => [...u, { key, name: f.name || "pasted image", pct: 0 }]);
      const x = new XMLHttpRequest();
      x.open("POST", `/api/channels/${channelId}/upload?name=${encodeURIComponent(f.name || "pasted.png")}`);
      x.setRequestHeader("content-type", f.type || "application/octet-stream");
      x.upload.onprogress = (e) => setUploads((u) => u.map((v) => v.key === key ? { ...v, pct: e.total ? Math.round(e.loaded / e.total * 100) : 0 } : v));
      x.onload = () => {
        if (x.status < 300) setUploads((u) => u.filter((v) => v.key !== key));
        else setUploads((u) => u.map((v) => v.key === key ? { ...v, error: x.responseText || "Failed" } : v));
      };
      x.onerror = () => setUploads((u) => u.map((v) => v.key === key ? { ...v, error: "Network problem" } : v));
      stick.current = true;
      x.send(f);
    }
  }, [channelId]);

  const pics = messages.map((m) => m.file).filter(isImage) as Pic[];
  const viewIndex = viewing ? pics.findIndex((f) => f.id === viewing) : -1;
  let lastAuthor = "", lastAt = 0, lastDay = "";
  return (
    <section className="chat" aria-label={`Chat in ${channelName}`}
      onDragOver={(e) => { if (canWrite && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrag(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }}
      onDrop={(e) => { e.preventDefault(); setDrag(false); if (canWrite && e.dataTransfer.files.length) upload(e.dataTransfer.files); }}>
      {viewIndex >= 0 && <Viewer key={viewing} pics={pics} start={viewIndex} onClose={() => setViewing(null)} />}
      <div className="messages" ref={list} onScroll={onScroll}>
        {messages.length === 0 && <p className="empty">{canWrite ? <>This is the start of <b>#{channelName}</b>. Say hi, or drop a file here.</> : <>Chat is off in <b>#{channelName}</b>: it&apos;s for talking.</>}</p>}
        {messages.map((m) => {
          const day = fmtDay(m.at);
          const showDay = day !== lastDay;
          const grouped = !showDay && m.author === lastAuthor && m.at - lastAt < 5 * 60000;
          lastAuthor = m.author; lastAt = m.at; lastDay = day;
          return (
            <Fragment key={m.id}>
              {showDay && <div className="day"><span>{day}</span></div>}
              <article id={`msg-${m.id}`} className={"msg" + (grouped && !m.replyTo ? " grouped" : "") + (mentionsMe(m, me) ? " mentioned" : "") + (flash === m.id ? " flash" : "")}
                onTouchStart={() => { if (m.deleted) return; clearTimeout(longPress.current); longPress.current = setTimeout(() => { navigator.vibrate?.(10); setSheet(m); }, 450); }}
                onTouchEnd={() => clearTimeout(longPress.current)} onTouchMove={() => clearTimeout(longPress.current)}>
                {m.replyTo && <button className="reply-to" onClick={() => jump(m.replyTo!.id)}>
                  <Icon name="reply" size={12} />{m.replyTo.author ? <><b>{m.replyTo.author}</b><span>{m.replyTo.text || "Message deleted"}</span></> : <span>An older message</span>}</button>}
                {grouped && !m.replyTo ? <span className="msg-gutter"><time>{fmtTime(m.at)}</time></span> : <Avatar name={m.author} size={36} />}
                <div className="msg-body">
                  {!(grouped && !m.replyTo) && <header><b>{m.author}</b> <time>{fmtTime(m.at)}</time></header>}
                  {m.deleted ? <p className="deleted">Message deleted</p>
                    : editing?.id === m.id ? (
                      <div className="edit-box">
                        <textarea autoFocus value={editing.text} rows={Math.min(6, editing.text.split("\n").length)} aria-label="Edit your message"
                          onChange={(e) => setEditing({ id: m.id, text: e.target.value })}
                          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void saveEdit(); } if (e.key === "Escape") { e.stopPropagation(); setEditing(null); } }} />
                        <small>Enter to save · Esc to cancel</small>
                      </div>)
                    : m.text && (onlyEmoji(m.text)
                      ? <p className="big-emoji"><Emojis text={m.text} size={48} />{m.edited && <span className="edited"> (edited)</span>}</p>
                      : <p><Linked text={m.text} names={nameSet} />{m.edited && <span className="edited"> (edited)</span>}</p>)}
                  {m.rec ? <RecView rec={m.rec} file={m.file} mine={m.author === me} onDelete={() => setSure(m.id)} />
                    : m.file && <FileView f={m.file} onOpen={(f) => setViewing(f.id)} />}
                  {!m.deleted && Object.keys(m.reactions ?? {}).length > 0 && (
                    <div className="reacts">{Object.entries(m.reactions!).map(([e, who]) => (
                      <button key={e} className={who.includes(me) ? "mine" : undefined} title={who.join(", ")} onClick={() => react(m.id, e)}><Emo e={e} size={18} /> {who.length}</button>))}
                      <button className="add" aria-label="Add a reaction" onClick={() => setFullPick(m.id)}><Icon name="smile" size={14} />+</button></div>)}
                </div>
                {!m.deleted && editing?.id !== m.id && canWrite && (
                  <div className={"msg-tools" + (picking === m.id || sure === m.id ? " open" : "")}>
                    {sure === m.id ? <>
                      <span className="sure">Delete?</span>
                      <button className="danger" onClick={() => remove(m.id)} aria-label="Yes, delete"><Icon name="check" size={15} /></button>
                      <button onClick={() => setSure(null)} aria-label="Keep it"><Icon name="x" size={15} /></button>
                    </> : <>
                      <button onClick={() => setPicking(picking === m.id ? null : m.id)} title="React" aria-label="React"><Icon name="smile" size={16} /></button>
                      <button onClick={() => { setReplyTo(m); box.current?.focus(); }} title="Reply" aria-label="Reply"><Icon name="reply" size={16} /></button>
                      {m.author === me && !m.rec && <button onClick={() => setEditing({ id: m.id, text: m.text })} title="Edit" aria-label="Edit"><Icon name="pencil" size={15} /></button>}
                      {m.author === me && !(m.rec && !m.file) && <button onClick={() => setSure(m.id)} title="Delete" aria-label="Delete"><Icon name="trash" size={15} /></button>}
                      {m.author !== me && <button onClick={() => setReporting({ id: m.id, reason: "" })} title="Report to the site owner" aria-label="Report"><Icon name="flag" size={15} /></button>}
                    </>}
                    {picking === m.id && <div className="react-pick">{REACTIONS.map((e) => <button key={e} onClick={() => react(m.id, e)} aria-label={`React ${e}`}><Emo e={e} size={24} /></button>)}
                      <button onClick={() => { setPicking(null); setFullPick(m.id); }} aria-label="More emoji" title="More"><Icon name="plus" size={18} /></button></div>}
                  </div>)}
                {reporting?.id === m.id && (
                  <form className="report-box" onSubmit={(e) => { e.preventDefault(); void report(); }}>
                    <Icon name="flag" size={14} /><span>Report to the site owner?</span>
                    <input autoFocus value={reporting.reason} maxLength={300} placeholder="What's wrong (optional)" aria-label="What's wrong"
                      onChange={(e) => setReporting({ id: m.id, reason: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape") setReporting(null); }} />
                    <button className="btn danger">Report</button><button type="button" className="link" onClick={() => setReporting(null)}>Cancel</button>
                  </form>)}
                {fullPick === m.id && <div className="react-full" style={pickAt}><EmojiPicker me={me} stickers={false} onPick={(e) => react(m.id, e)} onClose={() => setFullPick(null)} /></div>}
              </article>
            </Fragment>
          );
        })}
      </div>
      {uploads.length > 0 && (
        <ul className="uploads">
          {uploads.map((u) => (
            <li key={u.key}>
              <span>{u.name}</span>
              {u.error ? <em>{u.error}</em> : <progress max={100} value={u.pct} />}
              {u.error && <button className="icon-btn" aria-label="Dismiss" onClick={() => setUploads((x) => x.filter((v) => v.key !== u.key))}><Icon name="x" size={16} /></button>}
            </li>
          ))}
        </ul>
      )}
      {err && <p className="error">{err}</p>}
      {reported && <p className="toast-inline" role="status"><Icon name="check" size={14} /> Reported. The site owner will have a look.</p>}
      {!canWrite ? <p className="chat-off">{watching ? "You're reading along: only its members can write here." : messages.length ? "Chat is off in this channel." : ""}</p> :
      <>
      {replyTo && <div className="replying"><Icon name="reply" size={14} /><span>Replying to <b>{replyTo.author}</b>: <Emojis text={replyTo.text.slice(0, 80)} size={16} /></span>
        <button className="icon-btn" onClick={() => setReplyTo(null)} aria-label="Cancel reply"><Icon name="x" size={14} /></button></div>}
      {sugg && matches.length > 0 && <ul className="mention-list" role="listbox" aria-label="People">
        {matches.map((n, i) => <li key={n} role="option" aria-selected={i === sugg.hi} className={i === sugg.hi ? "hi" : undefined}
          onPointerDown={(e) => { e.preventDefault(); pickName(n); }}>{n === "here" ? <><span className="here">@</span>here<small>everyone in this channel</small></> : <><Avatar name={n} size={20} />{n}</>}</li>)}
      </ul>}
      <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <button type="button" className="icon-btn" title="Share a file" aria-label="Share a file" onClick={() => fileInput.current?.click()}><Icon name="clip" /></button>
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => { if (e.target.files) upload(e.target.files); e.target.value = ""; }} />
        <textarea ref={box} rows={1} value={text} placeholder={`Message #${channelName}`} enterKeyHint="send"
          onChange={(e) => {
            setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight, 160) + "px";
            const at = e.target.value.slice(0, e.target.selectionStart ?? 0).match(/(?:^|\s)@([\p{L}\p{N}_.\-]*)$/u);
            setSugg(at ? { q: at[1], hi: 0 } : null);
          }}
          onKeyDown={(e) => {
            if (sugg && matches.length) {
              if (e.key === "ArrowDown") { e.preventDefault(); setSugg({ ...sugg, hi: (sugg.hi + 1) % matches.length }); return; }
              if (e.key === "ArrowUp") { e.preventDefault(); setSugg({ ...sugg, hi: (sugg.hi + matches.length - 1) % matches.length }); return; }
              if (e.key === "Tab" || e.key === "Enter") { e.preventDefault(); pickName(matches[sugg.hi]); return; }
              if (e.key === "Escape") { setSugg(null); return; }
            }
            if (e.key === "Escape" && replyTo) { setReplyTo(null); return; }
            if (e.key === "ArrowUp" && !text) { const mine = [...messages].reverse().find((x) => x.author === me && !x.deleted && x.text); if (mine) { e.preventDefault(); setEditing({ id: mine.id, text: mine.text }); } return; }
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); }
          }}
          onPaste={(e) => { const fs = Array.from(e.clipboardData.files); if (fs.length) { e.preventDefault(); upload(fs); } }} />
        <button type="button" className={"icon-btn" + (fullPick === "box" ? " on" : "")} title="Emoji and stickers" aria-label="Emoji and stickers"
          onClick={() => setFullPick(fullPick === "box" ? null : "box")}><Icon name="smile" /></button>
        {fullPick === "box" && <div className="composer-pick"><EmojiPicker me={me} onPick={insert} onClose={() => setFullPick(null)} /></div>}
        <button type="submit" className="icon-btn send" aria-label="Send" disabled={!text.trim()}><Icon name="send" /></button>
      </form>
      </>}
      {sheet && <>
        <div className="sheet-scrim dim" style={{ zIndex: 60 }} onClick={() => setSheet(null)} />
        <div className="msg-sheet" role="dialog" aria-label="Message actions">
          <div className="grab" />
          <div className="sheet-emojis">{REACTIONS.slice(0, 6).map((e) => <button key={e} onClick={() => react(sheet.id, e)}><Emo e={e} size={30} /></button>)}
            <button onClick={() => { const id = sheet.id; setSheet(null); setFullPick(id); }} aria-label="More emoji"><Icon name="plus" size={22} /></button></div>
          <button onClick={() => { setReplyTo(sheet); setSheet(null); box.current?.focus(); }}><Icon name="reply" size={18} /> Reply</button>
          {sheet.author === me && <button onClick={() => { setEditing({ id: sheet.id, text: sheet.text }); setSheet(null); }}><Icon name="pencil" size={18} /> Edit</button>}
          {sheet.text && <button onClick={() => { void navigator.clipboard?.writeText(sheet.text); setSheet(null); }}><Icon name="copy" size={18} /> Copy text</button>}
          {sheet.author !== me && <button onClick={() => { setReporting({ id: sheet.id, reason: "" }); setSheet(null); }}><Icon name="flag" size={18} /> Report</button>}
          {sheet.author === me && (sure === sheet.id
            ? <button className="danger" onClick={() => remove(sheet.id)}><Icon name="trash" size={18} /> Yes, delete it</button>
            : <button className="danger" onClick={() => setSure(sheet.id)}><Icon name="trash" size={18} /> Delete</button>)}
        </div>
      </>}
      {drag && <div className="drop-hint">Drop to share in #{channelName}</div>}
    </section>
  );
}
