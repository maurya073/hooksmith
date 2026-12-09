"use client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

const CHIPS = [
  "Cut out the pauses",
  "Add bold yellow captions",
  "Make it vertical for Reels",
  "Add my hook text at the start",
  "Add my music quietly underneath",
  "Make the sound clear and loud",
  "Keep it under 30 seconds",
];
const label = n => n.replace(/^\d+-/, "").replace(/\.(mp4|mp3)$/, "").replace(/-/g, " ");
const wordsCache = {};
// Development only: lets tests drive the editor from the browser console.
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") import("@/lib/editor").then(m => { window.__hooksmithEditor = m; });

async function transcribe(blob) {
  const fd = new FormData();
  fd.append("audio", blob, "voice.mp3");
  const r = await fetch("/api/edits/transcribe", { method: "POST", body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Captions failed.");
  return j.words || [];
}

export default function EditPanel({ file, files, ideas, upload, onSaved, onClose }) {
  const [prompt, setPrompt] = useState("");
  const [ideaId, setIdeaId] = useState("");
  const [plan, setPlan] = useState(null);
  const [last, setLast] = useState(null);       // recipe of the last finished edit, for follow-ups
  const [phase, setPhase] = useState("idle");   // idle | planning | planned | rendering | done | saving | saved
  const [step, setStep] = useState({ text: "", p: 0 });
  const [result, setResult] = useState(null);
  const [msg, setMsg] = useState("");
  const box = useRef(null);
  const music = files.filter(f => f.kind === "audio");
  const idea = (ideas || []).find(i => i.id === ideaId) || null;
  const mobile = typeof navigator !== "undefined" && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);

  useEffect(() => { box.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [file.name]);
  useEffect(() => () => { if (result?.url) URL.revokeObjectURL(result.url); }, [result]);

  async function makePlan(e) {
    e?.preventDefault();
    if (prompt.trim().length < 3) { setMsg("Tell me what kind of edit you want, or tap the suggestions above."); return; }
    setMsg(""); setPhase("planning");
    try {
      const r = await fetch("/api/edits/plan", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, prev: last, musicFiles: music.map(m => m.name), idea }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not plan the edit.");
      const notes = [...(j.notes || [])];
      if (j.recipe.captions.on && !j.captions) {
        j.recipe.captions.on = false;
        j.steps = j.steps.filter(s => !/captions/i.test(s));
        notes.push("Captions are off: they need a free GROQ_API_KEY in the settings (console.groq.com).");
      }
      if (j.demo) notes.push("No AI key is set, so I read your request with simple keyword rules. Add a free GEMINI_API_KEY for smarter edits.");
      setPlan({ ...j, notes });
      setPhase("planned");
    } catch (e) { setMsg(e.message); setPhase(last ? "done" : "idle"); }
  }

  async function render() {
    setPhase("rendering"); setMsg(""); setStep({ text: "Starting", p: 0 });
    try {
      const { renderEdit } = await import("@/lib/editor");
      const m = plan.recipe.music ? music.find(x => x.name === plan.recipe.music.file) : null;
      const out = await renderEdit({
        srcUrl: file.url, recipe: plan.recipe, musicUrl: m?.url || null, transcribe,
        words: wordsCache[file.name], onStep: (text, p) => setStep({ text, p }),
      });
      if (out.words) wordsCache[file.name] = out.words;
      if (result?.url) URL.revokeObjectURL(result.url);
      setResult({ url: URL.createObjectURL(out.blob), blob: out.blob, duration: out.duration, size: out.size });
      setLast(plan.recipe); setPrompt(""); setPhase("done");
    } catch (e) { console.error(e); setMsg(e.message || "The edit failed."); setPhase("planned"); }
  }

  async function save() {
    setPhase("saving"); setMsg("");
    try {
      const f = new File([result.blob], `${label(file.name)} edited.mp4`, { type: "video/mp4" });
      await upload(f);
      setPhase("saved"); onSaved?.();
    } catch (e) { setMsg(e.message); setPhase("done"); }
  }

  const busy = phase === "planning" || phase === "rendering" || phase === "saving";
  return (
    <motion.div ref={box} className="editor glass" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}>
      <div className="ehead">
        <div><b>Edit “{label(file.name)}”</b><span>Say how you want it edited. I&apos;ll show you the plan before I start.</span></div>
        <button className="pbtn" type="button" onClick={onClose} disabled={busy}>Close</button>
      </div>
      {mobile && <div className="demo">Editing runs on your device. It works best on a laptop or desktop computer; phones may be slow or run out of memory.</div>}

      <form onSubmit={makePlan}>
        <div className="chips small">
          {CHIPS.map(c => <button type="button" key={c} className="chip" disabled={busy}
            onClick={() => setPrompt(p => (p.trim() ? p.trim().replace(/[.,]?$/, ", ") + c.toLowerCase() : c))}>{c}</button>)}
        </div>
        <textarea className="inp eprompt" rows={3} value={prompt} disabled={busy} onChange={e => setPrompt(e.target.value)}
          placeholder={last ? "Change something, e.g. make the captions pink, or remove the music" : 'e.g. Cut the pauses, add bold yellow captions, show "3 mistakes every café makes" at the start, keep it under 30 seconds'} />
        <div className="erow">
          {ideas?.length ? (
            <select className="inp esel" value={ideaId} disabled={busy} onChange={e => setIdeaId(e.target.value)} aria-label="Use a script idea">
              <option value="">Use a script idea (optional)</option>
              {ideas.map(i => <option key={i.id} value={i.id}>{i.title}{i.textHook ? ` — “${i.textHook}”` : ""}</option>)}
            </select>
          ) : <span className="hint">Tip: write ideas in the Studio above, then pick one here to use its hook text.</span>}
          <button className="pbtn go" disabled={busy}>{phase === "planning" ? "Planning..." : last ? "Plan the change" : "Plan my edit"}</button>
        </div>
        {!music.length && <p className="hint">Want music? Upload an MP3 above and it will show up as an option.</p>}
      </form>

      <AnimatePresence>
        {plan && (phase === "planned" || phase === "rendering") && (
          <motion.div className="eplan" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
            <b>Here&apos;s what I&apos;ll do</b>
            <ul>{plan.steps.map((s, i) => <li key={i}>{s}</li>)}</ul>
            {plan.notes?.length > 0 && <ul className="enotes">{plan.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
            {phase === "planned" && <div className="row"><button type="button" className="pbtn go" onClick={render}>Looks good, edit it</button><span className="hint">Usually under a minute on a laptop. Keep this tab open.</span></div>}
          </motion.div>
        )}
      </AnimatePresence>

      {phase === "rendering" && (
        <div className="eprog" aria-live="polite">
          <span>{step.text}{step.p > 0 && step.p < 1 ? ` · ${Math.round(step.p * 100)}%` : "..."}</span>
          <span className="pb"><i style={{ width: `${Math.max(3, step.p * 100)}%` }} /></span>
        </div>
      )}

      {result && (phase === "done" || phase === "saving" || phase === "saved") && (
        <div className="eresult">
          <video src={result.url} controls playsInline style={{ aspectRatio: `${result.size[0]} / ${result.size[1]}` }} />
          <div className="einfo">
            <b>Your edit is ready</b>
            <span>{Math.round(result.duration)} s · {result.size[0]}×{result.size[1]} · {(result.blob.size / 1048576).toFixed(1)} MB</span>
            <div className="row">
              <a className="pbtn go" href={result.url} download={`${label(file.name)} edited.mp4`}>Download</a>
              <button type="button" className="pbtn" onClick={save} disabled={phase !== "done"}>{phase === "saving" ? "Saving..." : phase === "saved" ? "Saved to your footage" : "Save to my footage"}</button>
            </div>
            <span className="hint">Not quite right? Type a change above, like “make the captions bigger” or “no music”.</span>
          </div>
        </div>
      )}
      {msg && <div className="err">{msg}</div>}
    </motion.div>
  );
}
