"use client";
import { useEffect, useState } from "react";
import { loadBrand } from "./BrandKit";
import { suggestSlots, windowFromReport } from "@/lib/posttime";

const label = n => n.replace(/^\d+-/, "").replace(/\.(mp4|mp3)$/, "").replace(/-/g, " ");
const wait = ms => new Promise(r => setTimeout(r, ms));
const pad = n => String(n).padStart(2, "0");
const dStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const tStr = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const nice = d => d.toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
const STAT = { scheduled: "Scheduled", processing: "Posting now", posted: "Posted", failed: "Failed", cancelled: "Cancelled" };

// Post one video from Your footage as a Reel. Nothing is posted until the person presses the button.
export default function IgPost({ onPosted, username }) {
  const [files, setFiles] = useState(null);
  const [pick, setPick] = useState("");
  const [caption, setCaption] = useState("");
  // "Post this" on a saved idea opens this page with its text as the caption to edit.
  useEffect(() => { try { const c = new URLSearchParams(window.location.search).get("caption"); if (c) setCaption(c.slice(0, 2000)); } catch {} }, []);
  const [state, setState] = useState("idle"); // idle | sending | processing | publishing | done | error
  const [msg, setMsg] = useState("");
  const [link, setLink] = useState("");
  const [writing, setWriting] = useState(false);
  const [capErr, setCapErr] = useState("");
  const [when, setWhen] = useState("now");          // now | auto | manual
  const [slots, setSlots] = useState([]);           // suggested times (Date)
  const [fromReport, setFromReport] = useState(false);
  const [autoIdx, setAutoIdx] = useState(0);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [jobs, setJobs] = useState([]);
  const [jobReady, setJobReady] = useState(true);
  const [okMsg, setOkMsg] = useState("");

  useEffect(() => {
    (async () => {
      let own = null;
      try { own = windowFromReport((await (await fetch("/api/instagram/report")).json()).report); } catch {}
      setFromReport(!!own); setSlots(suggestSlots(own, 4));
    })();
    loadJobs();
  }, []);
  async function loadJobs() {
    try { const j = await (await fetch("/api/instagram/schedule")).json(); setJobs(j.jobs || []); setJobReady(j.jobReady !== false); } catch {}
  }
  async function cancelJob(id) { await fetch("/api/instagram/schedule?id=" + encodeURIComponent(id), { method: "DELETE" }); loadJobs(); }
  function chosen() {
    if (when === "auto") return slots[autoIdx] || null;
    if (when === "manual" && date && time) { const d = new Date(`${date}T${time}`); return isNaN(d) ? null : d; }
    return null;
  }
  async function schedule() {
    const d = chosen(); setMsg(""); setOkMsg("");
    if (!d) { setMsg("Pick a date and time first."); setState("error"); return; }
    setState("sending");
    try {
      const r = await fetch("/api/instagram/schedule", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: pick, caption, at: d.toISOString(), how: when }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setState("idle"); setOkMsg("Scheduled for " + nice(d) + ". Hooksmith will post it then."); loadJobs();
    } catch (e) { setMsg(e.message || "Could not schedule."); setState("error"); }
  }

  useEffect(() => {
    fetch("/api/files").then(r => r.json()).then(j => {
      const v = (j.files || []).filter(f => f.kind === "video");
      setFiles(v); if (v[0]) setPick(v[0].name);
    }).catch(() => setFiles([]));
  }, []);

  // The AI writes a caption from the video title, the brand name and anything already typed. The person edits it before posting.
  async function write() {
    setWriting(true); setCapErr("");
    try {
      const r = await fetch("/api/instagram/caption", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ video: pick ? label(pick) : "", about: caption, brand: loadBrand()?.name || "", account: username || "" }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setCaption(j.caption);
    } catch (e) {
      setCapErr(e.message || "Could not write a caption right now.");
    }
    setWriting(false);
  }

  async function post() {
    setState("sending"); setMsg(""); setLink("");
    try {
      const r = await fetch("/api/instagram/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: pick, caption }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setState("processing");
      // Instagram downloads and processes the video. Check every 5 seconds, for up to 5 minutes.
      for (let i = 0; i < 60; i++) {
        await wait(5000);
        const s = await (await fetch("/api/instagram/publish?container=" + j.container)).json();
        if (s.error) throw new Error(s.error);
        if (s.status === "FINISHED") break;
        if (s.status === "ERROR" || s.status === "EXPIRED") throw new Error("Instagram could not use this video" + (s.detail ? ": " + s.detail : ". Reels must be MP4, 3 seconds to 15 minutes long."));
        if (i === 59) throw new Error("Instagram is taking too long. Try again in a few minutes.");
      }
      setState("publishing");
      const p = await (await fetch("/api/instagram/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ container: j.container }) })).json();
      if (!p.ok) throw new Error(p.error || "Instagram refused the post.");
      setLink(p.link || ""); setState("done"); onPosted?.();
    } catch (e) {
      setMsg(e.message || "Something went wrong."); setState("error");
    }
  }

  const busy = ["sending", "processing", "publishing"].includes(state);
  const STEP = { sending: "Sending the video to Instagram…", processing: "Instagram is processing the video. This takes up to a few minutes…", publishing: "Publishing…" };

  return (
    <section className="sec">
      <h2 style={{ fontSize: 22 }}>Post a Reel</h2>
      <p>Pick a video from Your footage (finished edits are saved there), write the caption, and post it to your Instagram as a Reel.</p>
      {files && !files.length && <div className="empty"><b>No videos yet</b>Upload or edit a video on the Ideas page first. It will show up here.</div>}
      {files && files.length > 0 && (
        <div className="file" style={{ maxWidth: 520 }}>
          <label className="l" htmlFor="igvid">Video</label>
          <select id="igvid" className="inp" value={pick} onChange={e => setPick(e.target.value)} disabled={busy}>
            {files.map(f => <option key={f.name} value={f.name}>{label(f.name)}</option>)}
          </select>
          {files.find(f => f.name === pick)?.url && <video src={files.find(f => f.name === pick).url} controls playsInline />}
          <div className="capbar">
            <label className="l" htmlFor="igcap">Caption</label>
            <button className="pbtn" type="button" onClick={write} disabled={busy || writing || !pick}>{writing ? "Writing…" : caption.trim() ? "✨ Rewrite it for me" : "✨ Write it for me"}</button>
          </div>
          <textarea id="igcap" className="inp" rows={6} maxLength={2200} value={caption} onChange={e => setCaption(e.target.value)} disabled={busy || writing} placeholder="Write the caption, or type a few words about the video and press Write it for me." />
          {capErr && <div className="err">{capErr}</div>}
          <label className="l">When to post</label>
          <div className="chips small" role="radiogroup" aria-label="When to post">
            <button type="button" className="chip" aria-pressed={when === "now"} onClick={() => setWhen("now")} disabled={busy}>Post now</button>
            <button type="button" className="chip" aria-pressed={when === "auto"} onClick={() => setWhen("auto")} disabled={busy}>Automatic: best time</button>
            <button type="button" className="chip" aria-pressed={when === "manual"} onClick={() => setWhen("manual")} disabled={busy}>Choose date and time</button>
          </div>
          {when === "auto" && (
            <div className="trend">
              <b>Hooksmith will post at the best time</b>
              <select className="inp" value={autoIdx} onChange={e => setAutoIdx(Number(e.target.value))} style={{ marginTop: 6 }}>
                {slots.map((s, i) => <option key={i} value={i}>{nice(s)}{i === 0 ? " (best)" : ""}</option>)}
              </select>
              <small>{fromReport ? "Based on when your own Reels did best." : "A general guide (Tuesday to Thursday, midday and evening). Press Read my account below to use your own results."} Times are in your own time zone.</small>
            </div>
          )}
          {when === "manual" && (
            <div className="trend">
              <b>Pick the date and time</b>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
                <input className="inp" type="date" style={{ width: 170 }} min={dStr(new Date())} value={date} onChange={e => setDate(e.target.value)} aria-label="Date" />
                <input className="inp" type="time" style={{ width: 140 }} value={time} onChange={e => setTime(e.target.value)} aria-label="Time" />
              </div>
              <div className="chips small" style={{ marginTop: 8 }}>
                {slots.map((s, i) => <button type="button" className="chip" key={i} onClick={() => { setDate(dStr(s)); setTime(tStr(s)); }}>{nice(s)}</button>)}
              </div>
              <small>Tap a suggestion to fill the date and time, or set your own.{fromReport ? " Suggestions come from your own results." : ""}</small>
            </div>
          )}
          {when !== "now" && !jobReady && <div className="err">Scheduled posting is not switched on yet. Ask the app owner to finish the one-time setup (see the setup note).</div>}
          {when === "now"
            ? <button className="pbtn go" type="button" onClick={post} disabled={busy || writing || !pick}>{busy ? "Posting…" : "Post to Instagram"}</button>
            : <button className="pbtn go" type="button" onClick={schedule} disabled={busy || writing || !pick || !jobReady}>{busy ? "Scheduling…" : "Schedule Reel"}</button>}
          <button className="pbtn" type="button" disabled={busy} onClick={() => { setCaption(""); setCapErr(""); setPick(files?.[0]?.name || ""); setWhen("now"); setDate(""); setTime(""); setState("idle"); setMsg(""); setLink(""); setOkMsg(""); }}>Remove and start over</button>
          {okMsg && <div className="demo" style={{ margin: 0 }}>{okMsg}</div>}
          {busy && <span className="hint">{STEP[state]}</span>}
          {state === "done" && <div className="demo" style={{ margin: 0 }}>Posted.{link && <> <a href={link} target="_blank" rel="noreferrer">See it on Instagram</a></>}</div>}
          {state === "error" && <div className="err">{msg}</div>}
        </div>
      )}
      {jobs.length > 0 && (
        <div className="file" style={{ maxWidth: 520, marginTop: 14 }}>
          <b>Scheduled Reels</b>
          <ul style={{ margin: "6px 0 0 18px", padding: 0 }}>
            {jobs.slice(0, 8).map(j => (
              <li key={j.id}>{label(j.name)} · {nice(new Date(j.at))} · <b>{STAT[j.status] || j.status}</b>
                {j.status === "scheduled" && <> <button type="button" className="pbtn" onClick={() => cancelJob(j.id)}>Cancel</button></>}
                {j.link && <> <a href={j.link} target="_blank" rel="noreferrer">open</a></>}
                {j.error && <div className="err">{j.error}</div>}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
