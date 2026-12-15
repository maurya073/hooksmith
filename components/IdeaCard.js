"use client";
import { useState, useRef, useEffect } from "react";
import { motion } from "framer-motion";
import Ring from "./Ring";
import Phone from "./Phone";
import Typed from "./Typed";
import ReelMaker from "./ReelMaker";
import { nthSlot, fmtSlot, windowFor } from "@/lib/posttime";

async function copy(text, set, label) {
  try { await navigator.clipboard.writeText(text); set("Copied"); setTimeout(() => set(label), 1400); }
  catch { set("Copy blocked"); }
}

export default function IdeaCard({ idea, index, model, canClip, preview, kind, ownWindow }) {
  const [slot, setSlot] = useState(null);
  useEffect(() => { if (kind) { const d = nthSlot(kind, index, new Date(), ownWindow); setSlot(d ? fmtSlot(d) : null); } }, [kind, index, ownWindow]);
  const [scene, setScene] = useState(-1);
  const [clip, setClip] = useState({ state: "idle", url: null, msg: "" });
  const [cp1, setCp1] = useState("Copy full script");
  const [cp2, setCp2] = useState("Copy AI video prompt");
  const [saved, setSaved] = useState("Save idea");
  const poll = useRef(null);
  useEffect(() => () => clearTimeout(poll.current), []);

  async function makeClip() {
    if (preview) return;
    setClip({ state: "making", url: null, msg: "Starting..." });
    try {
      const r = await fetch("/api/clips", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: idea.videoPrompt, model }) });
      const j = await r.json();
      // No paid AI-video key on this site: say so kindly and point to the free Reel maker below.
      if (j.demo) { setClip({ state: "info", url: null, msg: "AI clips need a paid AI-video plan, so they are off here. Use 🎬 Make this Reel below: it is free." }); return; }
      if (!r.ok || !j.requestId) throw new Error(j.error || "Failed");
      const tick = async () => {
        const s = await (await fetch(`/api/clips/status?id=${j.requestId}&model=${j.model}`)).json();
        if (s.status === "COMPLETED" && s.videoUrl) setClip({ state: "ready", url: s.videoUrl, msg: "" });
        else if (s.status === "FAILED" || s.error) setClip({ state: "idle", url: null, msg: s.error || "The clip failed." });
        else { setClip(c => ({ ...c, msg: s.status === "IN_QUEUE" ? "In the queue..." : "Making your clip..." })); poll.current = setTimeout(tick, 4000); }
      };
      tick();
    } catch (e) { setClip({ state: "idle", url: null, msg: e.message }); }
  }

  const full = `${idea.title} (${idea.hookType}, rated ${idea.rating.total}/10)\nText on screen: ${idea.textHook}\n\n` +
    idea.scenes.map(s => `${s.t}\n  SAY: ${s.say}\n  SHOW: ${s.show}`).join("\n\n");
  async function save() {
    if (preview || saved !== "Save idea") return;
    setSaved("Saving...");
    try {
      const r = await fetch("/api/saved", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idea, kind, slot }) });
      setSaved(r.ok ? "Saved" : "Could not save");
    } catch { setSaved("Could not save"); }
    setTimeout(() => setSaved("Save idea"), 2200);
  }
  const top = index < 3;
  return (
    <motion.article className={"card" + (top ? " best" : "")}
      initial={{ opacity: 0, y: 26, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: .5, delay: index * .09, ease: [.2, .8, .2, 1] }} whileHover={{ y: -3 }}>
      <div className="ctop">
        <span className="tag">{idea.hookType}</span>
        {top && <span className="tag hot">Start here</span>}
        <div className="ring" title="Estimated from rules and a small Library. It is not a view prediction.">
          <small>rating<br />of 10</small><Ring value={idea.rating.total} />
        </div>
      </div>
      <h3>{idea.title}</h3>
      <p className="hookline"><Typed text={idea.textHook} start /></p>
      <div className="body">
        <div className="scenes">
          {idea.scenes.map((s, i) => (
            <div className={"scene" + (scene === i ? " on" : "")} key={i}>
              <b>{s.t}</b>
              <p><em>Say</em>{s.say}<br /><em style={{ marginTop: 6 }}>Show</em>{s.show}</p>
            </div>
          ))}
        </div>
        <div>
          <Phone scenes={idea.scenes} videoUrl={clip.url} onScene={setScene} />
        </div>
      </div>
      <div className="row">
        <button className="pbtn go" type="button" disabled={preview || clip.state === "making"} title={preview ? "Works on your own ideas" : undefined} onClick={makeClip}>
          {clip.state === "making" ? clip.msg : clip.state === "ready" ? "Make another clip" : "Make AI clip"}
        </button>
        <button className="pbtn" type="button" onClick={() => copy(full, setCp1, "Copy full script")}>{cp1}</button>
        <button className="pbtn" type="button" onClick={() => copy(idea.videoPrompt, setCp2, "Copy AI video prompt")}>{cp2}</button>
        {!preview && <button className="pbtn" type="button" onClick={save}>{saved}</button>}
      </div>
      {clip.msg && clip.state === "idle" && <div className="err">{clip.msg}</div>}
      {clip.msg && clip.state === "info" && <div className="hint" style={{ marginTop: 8 }}>{clip.msg}</div>}
      <ReelMaker idea={idea} kind={kind} disabled={preview} />
      {(idea.sounds?.length > 0 || slot) && (
        <div className="trend">
          {idea.sounds?.length > 0 && <div><b>Trending sounds that match:</b>
            <ul>{idea.sounds.map(s => <li key={s.title}><b>{s.title}</b> - {s.artist}{s.own ? " (original audio)" : ""}<span> {s.use}</span></li>)}</ul>
            <small>Trending as of {idea.soundsAsOf}. Search the sound in Instagram's audio picker. If it is greyed out for business accounts, use an "original audio" sound or royalty-free music.</small>
          </div>}
          {slot && <div style={{ marginTop: 8 }}><b>Best time to post:</b> {slot}<br /><small>{windowFor(kind, ownWindow).why}. A general guide, not your own account's numbers.</small></div>}
        </div>
      )}
      {idea.why ? <div className="evid">Why: {idea.why}</div> : null}
      <details><summary>Why this rating</summary>
        {idea.rating.parts.map(p => <div key={p.label}>{p.label}: <b>{p.score}/{p.max}</b> - {p.note}</div>)}
      </details>
    </motion.article>
  );
}
