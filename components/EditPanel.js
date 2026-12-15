"use client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { label, BUILTIN_MUSIC, VOICES } from "@/lib/recipe";
import VoicePicker from "@/components/VoicePicker";

const VIDEO_CHIPS = [
  "Edit it like a pro",
  "Add music that matches the mood",
  "Speed through the boring parts",
  "Build up to the big moment",
  "Add pop-up emoji",
  "Make the voice sound studio clear",
  "Start with the best moment",
  "Add sound effects",
  "Smooth camera moves and transitions",
  "Add stock B-roll",
  "Add a Follow for more end card",
  "Cut the pauses and the ums",
  "Add bold yellow captions",
  "Kinetic captions that pop in word by word",
  "Punch-in zooms",
  "Give it a warm cinematic look",
  "Hide the old captions",
  "Change the words with a new AI voice",
  "Same words, better AI voice",
  "Keep the old captions",
  "Change the music",
  "Hinglish captions",
  "Captions in Hindi",
  "Keep it under 30 seconds",
];
const AUDIO_CHIPS = [
  "Edit it like a pro",
  "Cut the pauses and the ums",
  "Add bold yellow captions",
  "Make the sound clear and loud",
  "Add my music quietly underneath",
  "Keep it under 30 seconds",
];
const factsCache = {};
const voiceCache = {};
// Development only: lets tests drive the editor from the browser console.
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") import("@/lib/editor").then(m => { window.__hooksmithEditor = m; });

export async function transcribe(blob, language) {
  const fd = new FormData();
  fd.append("audio", blob, "voice.mp3");
  if (language) fd.append("language", language);
  const r = await fetch("/api/edits/transcribe", { method: "POST", body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Captions failed.");
  const words = j.words || [];
  words.language = j.language || null;   // e.g. "Hindi": lets the editor write Hindi captions in the right letters
  return words;
}

// Hindi letters or Hinglish: the same words in another alphabet, one for one (free AI).
async function convert(words, to) {
  const r = await fetch("/api/edits/script", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ words, to }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Could not convert the captions.");
  return j.words;
}
const joinCache = {};

export async function makeVoice({ script, voice }) {
  const k = voice + "|" + script;
  if (voiceCache[k]) return voiceCache[k];
  const r = await fetch("/api/edits/voice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ script, voice }) });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || "Could not make the voiceover."); }
  return (voiceCache[k] = URL.createObjectURL(await r.blob()));
}

// The AI watches a small copy of the video and returns shot notes (free Gemini).
async function watch(blob, duration) {
  const fd = new FormData();
  fd.append("video", blob, "proxy.mp4"); fd.append("duration", String(duration));
  // Watching is a bonus: if the free AI is busy, the edit goes on without shot notes after a minute.
  const r = await fetch("/api/edits/watch", { method: "POST", body: fd, signal: AbortSignal.timeout(60000) }).catch(() => null);
  return r?.ok ? await r.json().catch(() => null) : null;
}

const brollCache = {};
async function fetchBroll(query, orientation) {
  const k = orientation + "|" + query;
  if (brollCache[k]) return brollCache[k];
  const r = await fetch("/api/edits/broll", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, orientation }) });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || "No stock clip."); }
  return (brollCache[k] = URL.createObjectURL(await r.blob()));
}

export default function EditPanel({ file, files, ideas, brand, upload, onSaved, onClose }) {
  const isAudio = file.kind === "audio";
  const [prompt, setPrompt] = useState("");
  const [ideaId, setIdeaId] = useState("");
  const [output, setOutput] = useState("video");   // for MP3s: "video" (captioned Reel) or "audio" (cleaned MP3)
  const [plan, setPlan] = useState(null);
  const [last, setLast] = useState(null);           // recipe of the last finished edit, for follow-ups
  const [phase, setPhase] = useState("idle");       // idle | reading | planning | planned | rendering | done | saving | saved
  const [step, setStep] = useState({ text: "", p: 0 });
  const [result, setResult] = useState(null);
  const [compare, setCompare] = useState(false);
  const [multi, setMulti] = useState(false);        // make 3 versions in different styles
  const [results, setResults] = useState([]);       // all versions made
  const [pick, setPick] = useState(0);
  const [msg, setMsg] = useState("");
  const [voice, setVoice] = useState(null);         // the voice the creator picked for a new voiceover
  const [src, setSrc] = useState(file.url || joinCache[file.key]?.url || null);   // joined clips get a URL once joined
  const box = useRef(null);
  const music = files.filter(f => f.kind === "audio" && f.name !== file.name);
  const idea = (ideas || []).find(i => i.id === ideaId) || null;
  const mobile = typeof navigator !== "undefined" && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
  const chips = isAudio ? AUDIO_CHIPS : VIDEO_CHIPS;

  useEffect(() => { box.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [file.name]);


  const fkey = file.key || file.name;
  // Several clips: join them into one video first, then everything else works on the joined clip.
  async function getSrc() {
    if (!file.clips) return { url: file.url };
    if (!joinCache[fkey]) {
      const { joinClips } = await import("@/lib/editor");
      const j = await joinClips({ urls: file.clips, onStep: (text, p) => setStep({ text, p }) });
      joinCache[fkey] = { ...j, url: URL.createObjectURL(j.blob) };
    }
    setSrc(joinCache[fkey].url);
    return joinCache[fkey];
  }

  async function getFacts() {
    if (factsCache[fkey]) return factsCache[fkey];
    setPhase("reading");
    const j = await getSrc();
    const { analyze } = await import("@/lib/editor");
    const f = await analyze({ srcUrl: j.url, transcribe, watch, clipStarts: j.starts || null, onStep: text => setStep({ text, p: 0 }) });
    if (j.starts) { f.clips = j.starts.length; f.clipStarts = j.starts; }
    f.srcUrl = j.url;
    return (factsCache[fkey] = f);
  }

  async function makePlan(e) {
    e?.preventDefault();
    if (prompt.trim().length < 3) { setMsg("Tell me what kind of edit you want, or tap the suggestions above."); return; }
    setMsg("");
    try {
      const facts = await getFacts();
      setPhase("planning");
      const r = await fetch("/api/edits/plan", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt, prev: last, musicFiles: music.map(m => m.name), idea, output, versions: multi && !isAudio,
          facts: { duration: facts.duration, w: facts.w, h: facts.h, hasVideo: facts.hasVideo, hasAudio: facts.hasAudio, quietSeconds: facts.quietSeconds, words: facts.words, watch: facts.watch, language: facts.language, clips: facts.clips, clipStarts: facts.clipStarts,
            brand: brand ? { color: brand.color || null, logo: !!brand.logo, name: brand.name || "" } : null, ...(facts.seen ? { seen: facts.seen } : { frames: facts.frames }) },
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not plan the edit.");
      if (j.seen && !facts.seen) facts.seen = j.seen;
      const notes = [...(j.notes || [])];
      if (j.recipe.captions.on && !j.recipe.voiceover && !facts.words.length) {
        notes.push(facts.captionsError ? `Captions are off: ${facts.captionsError}` : "Captions are off: I could not hear any speech in this clip.");
        j.recipe.captions.on = false;
        j.steps = j.steps.filter(s => !/captions/i.test(s));
      }
      if (j.recipe.voiceover && !j.voice) notes.push("The new voiceover needs a free GEMINI_API_KEY or GROQ_API_KEY in the settings.");
      if (j.demo) notes.push("No AI key is set, so I read your request with simple keyword rules. Add a free GEMINI_API_KEY for smarter edits.");
      setPlan(withVoice({ ...j, notes, facts }, voice));
      setPhase("planned");
    } catch (e) { console.error(e); setMsg(e.message); setPhase(last ? "done" : "idle"); }
  }

  // Put the picked voice into the plan (and all 3 versions) and its step text.
  function withVoice(p, v) {
    if (!p || !v) return p;
    const fix = r => (r?.voiceover ? { ...r, voiceover: { ...r.voiceover, voice: v } } : r);
    return { ...p, recipe: fix(p.recipe), versions: p.versions?.map(x => ({ ...x, recipe: fix(x.recipe) })),
      steps: p.steps.map(s => s.replace(/AI voiceover \([^)]*\)/, `AI voiceover (${v}, ${VOICES[v]})`)) };
  }
  function pickVoice(v) { setVoice(v); setPlan(p => withVoice(p, v)); }
  const planVoice = plan?.recipe?.voiceover || plan?.versions?.find(x => x.recipe.voiceover)?.recipe.voiceover;
  const wantsVoice = !plan && /\b(voice|voiceover|narrat)/i.test(prompt) && !isAudio;
  const voiceLang = /[\u0900-\u097F]/.test(planVoice?.script || "") || /hindi/i.test(plan?.facts?.language || "") ? "hi" : "en";

  async function renderOne(r, label) {
    const { renderEdit } = await import("@/lib/editor");
    const m = r.music ? (BUILTIN_MUSIC[r.music.file] || music.find(x => x.name === r.music.file)) : null;
    let voiceUrl = null;
    if (r.voiceover) { setStep({ text: "Recording the new voiceover", p: 0 }); voiceUrl = await makeVoice(r.voiceover); }
    const broll = [], missed = [];
    if (r.broll.length && plan.facts.hasVideo) {
      const orientation = r.aspect === "9:16" || (r.aspect === "original" && plan.facts.h > plan.facts.w) ? "portrait" : r.aspect === "1:1" ? "square" : "landscape";
      for (const b of r.broll) {
        setStep({ text: `Finding stock footage of “${b.query}”`, p: 0 });
        try { broll.push({ ...b, url: await fetchBroll(b.query, orientation) }); } catch (e) { missed.push(e.message); }
      }
    }
    const out = await renderEdit({
      srcUrl: plan.facts.srcUrl || file.url, facts: plan.facts, recipe: r, musicUrl: m?.url || null, voiceUrl, broll, transcribe, convert,
      brand: brand ? { color: brand.color || null, name: brand.name || "", logoUrl: brand.logo || null } : null,
      onStep: (text, p) => setStep({ text: label ? `${label}: ${text}` : text, p }),
    });
    return { ...out, report: [...out.report, ...missed], recipe: r, name: label, url: URL.createObjectURL(out.blob) };
  }

  async function render() {
    setPhase("rendering"); setMsg(""); setCompare(false); setStep({ text: "Starting", p: 0 });
    try {
      const list = plan.versions?.length ? plan.versions : [{ recipe: plan.recipe, name: null }];
      const made = [];
      for (const v of list) made.push(await renderOne(v.recipe, v.name));
      results.forEach(x => URL.revokeObjectURL(x.url));
      setResults(made); setPick(0); setResult(made[0]);
      setLast(made[0].recipe); setPrompt(""); setPhase("done");
    } catch (e) { console.error(e); setMsg(e.message || "The edit failed."); setPhase("planned"); }
  }

  function choose(i) { setPick(i); setResult(results[i]); setLast(results[i].recipe); setPhase("done"); }

  async function save() {
    setPhase("saving"); setMsg("");
    try {
      const ext = result.kind === "audio" ? "mp3" : "mp4";
      const f = new File([result.blob], `${label(file.name)} edited.${ext}`, { type: result.kind === "audio" ? "audio/mpeg" : "video/mp4" });
      await upload(f);
      setPhase("saved"); onSaved?.();
    } catch (e) { setMsg(e.message); setPhase("done"); }
  }

  const busy = ["reading", "planning", "rendering", "saving"].includes(phase);
  const ext = result?.kind === "audio" ? "mp3" : "mp4";
  return (
    <motion.div ref={box} className="editor glass" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}>
      <div className="ehead">
        <div><b>Edit “{label(file.name)}”</b><span>{file.clips ? `${file.clips.length} clips, joined in the order you picked. ` : ""}Say how you want it edited, like you would tell a video editor. I&apos;ll listen to the clip and show you the plan first.</span></div>
        <button className="pbtn" type="button" onClick={onClose} disabled={busy}>Close</button>
      </div>
      {mobile && <div className="demo">Editing runs on your device. It works best on a laptop or desktop computer; phones may be slow or run out of memory.</div>}

      <form onSubmit={makePlan}>
        {isAudio && (
          <div className="seg" role="radiogroup" aria-label="What to make">
            <button type="button" className={output === "video" ? "on" : ""} disabled={busy} onClick={() => setOutput("video")}>Make a captioned video</button>
            <button type="button" className={output === "audio" ? "on" : ""} disabled={busy} onClick={() => setOutput("audio")}>Clean up the MP3</button>
          </div>
        )}
        <div className="chips small">
          {chips.map(c => <button type="button" key={c} className="chip" disabled={busy}
            onClick={() => setPrompt(p => (p.trim() ? p.trim().replace(/[.,]?$/, ", ") + c.toLowerCase() : c))}>{c}</button>)}
        </div>
        {wantsVoice && <VoicePicker value={voice} onChange={pickVoice} lang={voiceLang} disabled={busy} />}
        <textarea className="inp eprompt" rows={3} value={prompt} disabled={busy} onChange={e => setPrompt(e.target.value)}
          placeholder={last ? "Change something, e.g. make the captions pink, cooler colours, or change the music"
            : 'e.g. Edit it like a pro: cut the boring bits, punchy colours, zooms, bold captions, and show "3 mistakes every café makes" at the start'} />
        <div className="erow">
          {ideas?.length ? (
            <select className="inp esel" value={ideaId} disabled={busy} onChange={e => setIdeaId(e.target.value)} aria-label="Use a script idea">
              <option value="">Use a script idea (optional)</option>
              {ideas.map(i => <option key={i.id} value={i.id}>{i.title}{i.textHook ? ` — “${i.textHook}”` : ""}</option>)}
            </select>
          ) : <span className="hint">Tip: write ideas in the Studio above, then pick one here to use its hook text.</span>}
          {!isAudio && <label className="hint emulti"><input type="checkbox" checked={multi} disabled={busy} onChange={e => setMulti(e.target.checked)} /> Make 3 versions to choose from</label>}
          <button className="pbtn go" disabled={busy}>{phase === "reading" ? "Listening..." : phase === "planning" ? "Planning..." : last ? "Plan the change" : "Plan my edit"}</button>
        </div>
        <p className="hint">Music: 3 built-in tracks (upbeat, chill, dramatic) are free to use{music.length ? ", or ask for one of your MP3s by name" : ". You can also upload your own MP3 above"}.</p>
      </form>

      {phase === "reading" && (
        <div className="eprog" aria-live="polite"><span>{step.text}{step.p > 0 && step.p < 1 ? ` · ${Math.round(step.p * 100)}%` : "..."}</span><span className="pb">{step.p > 0 && step.p < 1 ? <i style={{ width: `${step.p * 100}%` }} /> : <i className="busy" />}</span></div>
      )}

      <AnimatePresence>
        {plan && (phase === "planned" || phase === "rendering") && (
          <motion.div className="eplan" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
            <b>Here&apos;s what I&apos;ll do</b>
            {plan.summary && <p className="esum">{plan.summary}</p>}
            <ul>{plan.steps.map((s, i) => <li key={i}>{s}</li>)}</ul>
            {plan.versions?.length > 0 && <p className="hint">You will get 3 versions of this edit: {plan.versions.map(v => v.name).join(", ")}. Making them takes about 3 times as long.</p>}
            {planVoice && <VoicePicker value={planVoice.voice} onChange={pickVoice} lang={voiceLang} disabled={phase !== "planned"}
              myWords={planVoice.script.split(/\s+/).slice(0, 22).join(" ")} makeVoice={makeVoice} />}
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
        <>
        {results.length > 1 && (
          <div className="seg evers" role="tablist" aria-label="Versions">
            {results.map((x, i) => <button key={i} type="button" className={pick === i ? "on" : ""} onClick={() => choose(i)} disabled={phase === "saving"}>{x.name}</button>)}
          </div>
        )}
        <div className={`eresult${compare ? " cmp" : ""}`}>
          <div className="eviews">
            {compare && (
              <figure>
                <figcaption>Before</figcaption>
                {isAudio ? <audio src={src} controls /> : <video src={src + "#t=0.1"} preload="metadata" controls playsInline />}
              </figure>
            )}
            <figure>
              {compare && <figcaption>After</figcaption>}
              {result.kind === "audio" ? <audio src={result.url} controls />
                : <video key={result.url} src={result.url + "#t=0.1"} preload="metadata" controls playsInline style={{ aspectRatio: `${result.size[0]} / ${result.size[1]}` }} />}
            </figure>
          </div>
          <div className="einfo">
            <b>Your edit is ready</b>
            <span>{Math.round(result.duration)} s{result.kind === "video" ? ` · ${result.size[0]}×${result.size[1]}` : " · MP3"} · {(result.blob.size / 1048576).toFixed(1)} MB</span>
            <div className="echanged">
              <b>What changed</b>
              <ul>{result.report.map((s, i) => <li key={i}>{s}</li>)}</ul>
            </div>
            <div className="row">
              <a className="pbtn go" href={result.url} download={`${label(file.name)} edited.${ext}`}>Download</a>
              <button type="button" className="pbtn" onClick={() => setCompare(c => !c)}>{compare ? "Hide the original" : "Compare with the original"}</button>
              <button type="button" className="pbtn" onClick={save} disabled={phase !== "done"}>{phase === "saving" ? "Saving..." : phase === "saved" ? "Saved to your footage" : "Save to my footage"}</button>
            </div>
            <span className="hint">Not quite right? Type a change above, like {result.kind === "audio" ? "“keep more of the pauses” or “make it louder”" : "“bigger captions”, “cooler colours” or “change the music”"}.{results.length > 1 ? " Changes apply to the version you picked." : ""}</span>
            {result.report.some(x => /stock clip/.test(x)) && <span className="hint">Stock footage from Pixabay or Pexels.</span>}
          </div>
        </div>
        </>
      )}
      {msg && <div className="err">{msg}</div>}
    </motion.div>
  );
}
