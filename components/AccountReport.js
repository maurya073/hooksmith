"use client";
import { useEffect, useState } from "react";

const fmt = v => v == null ? "n/a" : v >= 1e6 ? (v / 1e6).toFixed(1) + "M" : v >= 1e4 ? Math.round(v / 1e3) + "K" : Math.round(v).toLocaleString("en-US");

export default function AccountReport({ connected }) {
  const [rep, setRep] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { fetch("/api/instagram/report").then(r => r.json()).then(j => setRep(j.report || null)).catch(() => {}); }, []);
  async function run() {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/instagram/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tz: new Date().getTimezoneOffset() }) });
      const j = await r.json();
      if (j.error) setErr(j.error); else setRep(j.report);
    } catch { setErr("Could not read the account right now."); }
    setBusy(false);
  }
  if (!connected) return null;
  return (
    <section className="sec">
      <h2 style={{ fontSize: 22 }}>Read my account</h2>
      <p>Hooksmith reads your recent Reels, works out what has worked for you and the best days and times to post, and uses it when writing your next ideas.</p>
      <button className="pbtn go" type="button" disabled={busy} onClick={run}>{busy ? "Reading your Reels..." : rep ? "Read again" : "Read my account"}</button>
      {err && <div className="err" style={{ marginTop: 10 }}>{err}</div>}
      {rep && (
        <div className="trend" style={{ marginTop: 12 }}>
          <b>@{rep.username}: {rep.count} Reels read</b> <small>({new Date(rep.at).toLocaleDateString("en-GB")}{rep.usedViews ? `, real views for ${rep.usedViews}` : ", views hidden by Instagram, so likes and comments were used"})</small>
          {rep.summary && <p style={{ margin: "8px 0" }}>{rep.summary}</p>}
          {rep.bestDays?.length > 0 && <p style={{ margin: "6px 0" }}><b>Your best days:</b> {rep.bestDays.map(d => `${d.day} (n=${d.n})`).join(", ")}{rep.bestBands?.length ? <> · <b>Best time:</b> {rep.bestBands.map(b => b.band).join(", ")}</> : null}</p>}
          <details><summary>Best and weakest Reels</summary>
            <ul>{rep.top.map((x, i) => <li key={"t" + i}><b>Top:</b> {x.caption || "(no caption)"} <span>{fmt(x.views ?? x.likes)} {x.views != null ? "views" : "likes"}</span> {x.link && <a href={x.link} target="_blank" rel="noopener noreferrer">open</a>}</li>)}
              {rep.bottom.map((x, i) => <li key={"b" + i}><b>Weak:</b> {x.caption || "(no caption)"} <span>{fmt(x.views ?? x.likes)}</span></li>)}</ul>
          </details>
          <small>This is a small sample. Treat it as a pointer, not proof.</small>
        </div>
      )}
    </section>
  );
}
