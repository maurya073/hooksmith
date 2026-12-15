"use client";
import { useEffect, useState } from "react";
import { loadBrand } from "./BrandKit";

const label = n => n.replace(/^\d+-/, "").replace(/\.(mp4|mp3)$/, "").replace(/-/g, " ");
const wait = ms => new Promise(r => setTimeout(r, ms));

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
          <button className="pbtn go" type="button" onClick={post} disabled={busy || writing || !pick}>{busy ? "Posting…" : "Post to Instagram"}</button>
          {busy && <span className="hint">{STEP[state]}</span>}
          {state === "done" && <div className="demo" style={{ margin: 0 }}>Posted.{link && <> <a href={link} target="_blank" rel="noreferrer">See it on Instagram</a></>}</div>}
          {state === "error" && <div className="err">{msg}</div>}
        </div>
      )}
    </section>
  );
}
