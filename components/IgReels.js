"use client";
import { useEffect, useState } from "react";

const n = v => (v === null || v === undefined ? "–" : Number(v).toLocaleString());
const ROWS = [["views", "Views"], ["reach", "Reach"], ["likes", "Likes"], ["comments", "Comments"], ["shares", "Shares"], ["saved", "Saves"]];

// How well a Reel held people, compared with this account's own other Reels (Instagram does not share a Reel's length).
function stayRanks(reels) {
  const withAvg = reels.filter(r => r.watch && r.watch.avgMs > 0).map(r => ({ id: r.id, ms: r.watch.avgMs })).sort((a, b) => a.ms - b.ms);
  const out = {};
  if (withAvg.length < 3) return out;
  withAvg.forEach((x, i) => { const p = i / (withAvg.length - 1); out[x.id] = p >= 0.67 ? ["Held viewers well", "ok"] : p <= 0.33 ? ["Viewers left early", "low"] : ["Average hold", "mid"]; });
  return out;
}
const secs = ms => (ms / 1000).toFixed(1) + " s";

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

  const ranks = d ? stayRanks(d.reels) : {};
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
                {r.watch?.avgMs > 0 && (
                  <div className="fmeta" style={{ margin: "6px 0" }}>
                    <b style={{ textTransform: "none" }}>Stay: viewers watched {secs(r.watch.avgMs)} on average{ranks[r.id] ? ` · ${ranks[r.id][0]}` : ""}</b>
                    <span>{ranks[r.id] ? "Compared with your other Reels. " : "Post 3 or more Reels to see how it compares. "}{n(val("saved") + val("shares"))} saves and shares{val("reach") ? ` (${Math.round(((val("saved") || 0) + (val("shares") || 0)) / val("reach") * 1000)} per 1,000 reached)` : ""}.</span>
                  </div>
                )}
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
