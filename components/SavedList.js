"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const fmt = v => v == null ? "n/a" : v >= 1e6 ? (v / 1e6).toFixed(1) + "M" : v >= 1e4 ? Math.round(v / 1e3) + "K" : Math.round(v).toLocaleString("en-US");

function Summary({ items }) {
  const done = items.filter(i => i.status === "posted" && i.views != null && i.rating != null);
  if (done.length < 5) return <p className="muted">Post at least 5 saved ideas and add their views, and Hooksmith will show whether its ratings match real results. So far: {done.length}.</p>;
  const hi = done.filter(i => i.rating >= 7).map(i => i.views), lo = done.filter(i => i.rating < 7).map(i => i.views);
  const types = {};
  done.forEach(i => (types[i.hookType] = types[i.hookType] || []).push(i.views));
  const rows = Object.entries(types).map(([k, v]) => ({ k, m: med(v), n: v.length })).sort((a, b) => b.m - a.m);
  const verdict = hi.length && lo.length ? (med(hi) > med(lo) ? "The ratings are pointing the right way: higher-rated ideas got more views." : "Higher-rated ideas are not getting more views yet, so the rating rules need adjusting.") : "Not enough ideas on both sides of the 7/10 line yet.";
  return (
    <div className="trend">
      <b>Ratings vs real views ({done.length} posted)</b>
      <ul>
        <li>Rated 7 or more: median <b>{fmt(med(hi))}</b> views ({hi.length} Reels)</li>
        <li>Rated under 7: median <b>{fmt(med(lo))}</b> views ({lo.length} Reels)</li>
      </ul>
      <p style={{ margin: "4px 0" }}>{verdict} Small samples can mislead, so keep logging.</p>
      <small>By hook type: {rows.map(r => `${r.k} ${fmt(r.m)} (n=${r.n})`).join(" · ")}</small>
    </div>
  );
}

export default function SavedList() {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { fetch("/api/saved").then(r => r.json()).then(j => setItems(j.items || [])).catch(() => setErr("Could not load your saved ideas.")); }, []);

  async function patch(id, body) {
    setItems(list => list.map(i => i.id === id ? { ...i, ...body } : i));
    try { await fetch("/api/saved", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }) }); }
    catch { setErr("Could not save that change."); }
  }
  async function del(id) {
    if (!confirm("Delete this saved idea?")) return;
    setItems(list => list.filter(i => i.id !== id));
    await fetch("/api/saved?id=" + encodeURIComponent(id), { method: "DELETE" });
  }
  if (err) return <div className="err">{err}</div>;
  if (!items) return <p className="muted">Loading...</p>;
  return (
    <>
      <Summary items={items} />
      {items.length === 0 && <p className="muted">Nothing saved yet. Press <b>Save idea</b> on any idea card, then come back here to track it.</p>}
      <div className="cards">
        {items.map(i => {
          const full = `${i.title}\nText on screen: ${i.textHook}\n\n` + i.scenes.map(s => `${s.t}\n  SAY: ${s.say}\n  SHOW: ${s.show}`).join("\n\n");
          return (
            <article className="card" key={i.id}>
              <div className="ctop"><span className="tag">{i.hookType}</span>{i.rating != null && <span className="tag">rated {i.rating}/10</span>}<span className="tag">{i.status === "posted" ? "Posted" : "Planned"}</span></div>
              <h3>{i.title}</h3>
              <p className="hookline">{i.textHook}</p>
              <p className="muted" style={{ margin: "4px 0" }}>{i.kind}{i.slot ? ` · suggested: ${i.slot}` : ""}{i.sounds?.length ? ` · sound: ${i.sounds[0]}` : ""}</p>
              <div className="row" style={{ alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <button className="pbtn" type="button" onClick={() => patch(i.id, { status: i.status === "posted" ? "planned" : "posted", postedAt: i.status === "posted" ? null : new Date().toISOString().slice(0, 10) })}>{i.status === "posted" ? "Mark as planned" : "Mark as posted"}</button>
                {i.status === "posted" && <>
                  <label className="muted">Views <input className="inp" type="number" min="0" style={{ width: 120, display: "inline-block" }} defaultValue={i.views ?? ""} onBlur={e => e.target.value !== "" && patch(i.id, { views: e.target.value })} /></label>
                  <label className="muted">Posted <input className="inp" type="date" style={{ width: 160, display: "inline-block" }} defaultValue={i.postedAt || ""} onBlur={e => patch(i.id, { postedAt: e.target.value })} /></label>
                </>}
                <button className="pbtn" type="button" onClick={() => navigator.clipboard?.writeText(full)}>Copy script</button>
                <Link className="pbtn" href={"/instagram?caption=" + encodeURIComponent(i.textHook + "\n\n" + (i.spoken || ""))}>Post this</Link>
                <button className="pbtn" type="button" onClick={() => del(i.id)}>Delete</button>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
