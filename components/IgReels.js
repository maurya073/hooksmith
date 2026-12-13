"use client";
import { useEffect, useState } from "react";

const n = v => (v === null || v === undefined ? "–" : Number(v).toLocaleString());
const ROWS = [["views", "Views"], ["reach", "Reach"], ["likes", "Likes"], ["comments", "Comments"], ["shares", "Shares"], ["saved", "Saves"]];

// Your latest Reels and how each one did. Reloads when a new Reel is posted.
export default function IgReels({ refresh, username }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    setErr("");
    fetch("/api/instagram/reels").then(async r => {
      const j = await r.json();
      if (!live) return;
      if (!r.ok) setErr(j.error || "Could not load your Reels."); else setD(j);
    }).catch(() => live && setErr("Could not load your Reels."));
    return () => { live = false; };
  }, [refresh]);

  return (
    <section className="sec">
      <h2 style={{ fontSize: 22 }}>Your Reels and their numbers</h2>
      <p>Your latest Reels on @{d?.username || username || "your account"}, with the results Instagram reports. Use them to see which hooks worked.</p>
      {err && <div className="err">{err}</div>}
      {!d && !err && <p className="hint">Loading your Reels…</p>}
      {d && !d.reels.length && <div className="empty"><b>No Reels yet</b>Post one below and its numbers will show here.</div>}
      {d && d.reels.length > 0 && (
        <div className="igreels">
          {d.reels.map(r => {
            const i = r.insights || {};
            const val = k => (i[k] ?? (k === "likes" ? r.likes : k === "comments" ? r.comments : null));
            return (
              <div className="file" key={r.id}>
                {r.thumb ? <img src={r.thumb} alt="" className="igthumb" /> : <div className="igthumb" />}
                <div className="fmeta"><b style={{ textTransform: "none" }}>{r.caption || "Reel"}</b><span>{new Date(r.date).toLocaleDateString()}</span></div>
                <dl className="ignums">{ROWS.map(([k, label]) => <div key={k}><dt>{label}</dt><dd>{n(val(k))}</dd></div>)}</dl>
                {!r.insights && <span className="hint">Instagram did not share the full numbers for this Reel yet.</span>}
                <a className="pbtn" href={r.link} target="_blank" rel="noreferrer" style={{ textAlign: "center", textDecoration: "none" }}>Open on Instagram</a>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
