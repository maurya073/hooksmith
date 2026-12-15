"use client";
import { useState } from "react";
import { defaults, sanitize } from "@/lib/recipe";
import { transcribe, makeVoice } from "./EditPanel";
import { send } from "./Footage";
import { loadBrand } from "./BrandKit";
import { drawReel } from "./drawReel";

const LOOKS = [["stock", "Stock footage"], ["drawn", "Drawn (animated)"]];
const VOICES = [["Puck", "Man, upbeat"], ["Kore", "Woman, confident"], ["Fenrir", "Man, energetic"], ["Sulafat", "Woman, warm"]];

const audioLength = url => new Promise((ok, no) => {
  const a = new Audio(); a.preload = "metadata";
  a.onloadedmetadata = () => ok(a.duration); a.onerror = () => no(new Error("Could not read the voiceover."));
  a.src = url;
});

// The recipe of a finished faceless Reel: the editing rules of a short-form editor
// (hook on screen first, a cut every few seconds, 1-3 word captions with key words in colour,
// whooshes on cuts, music under the voice, an end screen with the call to action).
const REEL_SECONDS = 30;

// The best stock clip for a search that this Reel isn't using yet.
// For each business type in the picker: words a stock clip's tags must contain one of (parts of words,
// so "garden" also matches "gardener"), and a broad search for shots whose own search found nothing.
// Business names alone mislead: "landscaper" matches mountain scenery, and "hair" a beach clip with long hair.
const CLIP_WORDS = {
  "Café or restaurant": ["café", "cafe", "coffee", "restaurant", "barista", "chef", "dining", "cook", "espresso", "waiter"],
  "Hair salon or barber": ["hairdress", "hairstyl", "salon", "barber", "haircut", "hair dryer", "blow-dry", "hair cut"],
  "Gym or yoga studio": ["gym", "fitness", "workout", "yoga", "exercise", "training", "dumbbell", "weightlift", "pilates"],
  "Plumber or electrician": ["plumb", "faucet", "pipe", "sink", "electrician", "electrical", "wiring", "repairman"],
  "Real estate agent": ["real estate", "house", "apartment", "property", "home", "interior", "living room", "realtor", "villa"],
  "Boutique or online shop": ["boutique", "shopping", "clothing", "fashion", "store", "online shop", "retail", "dress"],
  "E-commerce brand": ["commerce", "online shop", "shopping", "package", "parcel", "delivery", "laptop", "product", "unboxing"],
  "Dentist or clinic": ["dentist", "dental", "teeth", "tooth", "clinic", "doctor", "medical", "patient", "nurse"],
  "Accountant or lawyer": ["accountant", "accounting", "lawyer", "legal", "office", "document", "calculator", "finance", "contract"],
  "Coach or tutor": ["coach", "tutor", "teacher", "teaching", "student", "study", "classroom", "lesson", "mentor"],
  "Photographer or agency": ["photograph", "camera", "photo shoot", "studio", "lens", "agency", "office", "creative"],
  "Auto repair": ["mechanic", "auto", "car repair", "garage", "engine", "tyre", "tire", "workshop", "vehicle"],
  "Pet groomer": ["groom", "dog", "puppy", "cat", "pet", "bath"],
  "Florist": ["florist", "flower", "bouquet", "rose", "tulip", "floral", "blossom"],
  "Bakery": ["bakery", "baker", "bread", "pastry", "cake", "croissant", "dough", "baking", "oven"],
  "Cleaning company": ["cleaning", "cleaner", "vacuum", "mop", "wiping", "housekeeping", "tidy", "dust"],
  "Landscaper": ["garden", "lawn", "mower", "hedge", "planting", "landscaping", "shrub", "pruning", "yard"],
  "Beauty clinic": ["beauty", "skincare", "skin care", "facial", "spa", "cosmetic", "makeup", "massage", "clinic"],
  "Wedding planner": ["wedding", "bride", "groom", "ceremony", "bouquet", "reception", "marriage"],
  "Nail or lash studio": ["nail", "manicure", "pedicure", "lash", "eyelash", "polish", "beauty salon"],
  "Software or AI tool": ["software", "computer", "laptop", "coding", "programming", "technology", "screen", "keyboard"],
  "Content creator": ["creator", "vlog", "influencer", "camera", "filming", "smartphone", "selfie", "microphone", "podcast"],
};
const BROAD = {
  "Gym or yoga studio": "gym workout", "Plumber or electrician": "plumber", "Real estate agent": "house interior",
  "Boutique or online shop": "clothing boutique", "E-commerce brand": "online shopping", "Accountant or lawyer": "office documents",
  "Landscaper": "gardening", "Nail or lash studio": "manicure", "Software or AI tool": "laptop coding", "Content creator": "vlogger camera",
};
// A business type typed in by hand: the start of each of its words ("Tattoo artist" → tattoo, artis).
const needWords = kind => CLIP_WORDS[kind] || String(kind || "").toLowerCase().split(/[^\p{L}]+/u)
  .filter(w => w.length > 2 && !["and", "the", "for", "shop", "store", "services", "service", "business", "company", "studio", "agency"].includes(w)).map(w => w.slice(0, 5));
const broadSearch = kind => BROAD[kind] || String(kind || "").split(" or ")[0];

async function reelClip(query, avoid, need) {
  const r = await fetch("/api/edits/broll", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, orientation: "portrait", best: true, avoid, need }) });
  if (!r.ok) throw new Error("No stock clip.");
  return { url: URL.createObjectURL(await r.blob()), page: r.headers.get("X-Page") || "" };
}

async function downloadClip(p) {
  const r = await fetch("/api/edits/broll", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) });
  if (!r.ok) throw new Error("Could not download a clip.");
  return URL.createObjectURL(await r.blob());
}

function reelRecipe({ script, voice, hook, cta, emphasis, drawn }) {
  return sanitize({
    ...defaults(),
    aspect: "9:16", fit: "crop", minLength: REEL_SECONDS,
    zoom: "mixed", transition: "whip", sfx: true,
    look: "punchy", progressBar: true, loudness: true, brand: true,
    // Drawn scenes keep the middle for the picture, so their captions sit at the bottom.
    captions: { on: true, style: "kinetic", position: drawn ? "bottom" : "middle", color: "yellow", size: "large", script: "auto" },
    emphasis,
    hook: hook ? { text: hook, seconds: 2.5, position: "top" } : null,
    endCard: cta ? { text: cta } : null,
    voiceover: { script, voice },
    keepVoice: false,
    music: { file: "builtin:upbeat", volume: 0.14, duck: true },
  });
}

// Turns an idea's script into a finished, postable Reel in the browser (free): shot list, stock clips, AI voice, edit.
export default function ReelMaker({ idea, kind, disabled }) {
  const [upPct, setUpPct] = useState(0);
  const [state, setState] = useState("idle"); // idle | making | done | saving | saved | error
  const [step, setStep] = useState({ text: "", p: 0 });
  const [voice, setVoice] = useState("Puck");
  const [look, setLook] = useState("stock");
  const [out, setOut] = useState(null);
  const [msg, setMsg] = useState("");

  async function make() {
    setState("making"); setMsg(""); setOut(null);
    try {
      const { buildShots, analyze, renderEdit } = await import("@/lib/editor");
      setStep({ text: "Planning the shots", p: 0 });
      const pr = await fetch("/api/reels/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idea, kind }) });
      const plan = await pr.json();
      if (!pr.ok) throw new Error(plan.error || "Could not plan the Reel.");
      const script = plan.lines.map(l => l.say).join(" ");

      setStep({ text: "Recording the voiceover", p: 0 });
      const voiceUrl = await makeVoice({ script, voice });
      const spoken = (await audioLength(voiceUrl)) + 0.5;
      const total = Math.max(REEL_SECONDS + 0.5, spoken);   // a Reel is at least 30 s: the end card holds after a short voice

      // Each shot lasts as long as its words take to say.
      const weight = plan.lines.map(l => Math.max(8, l.say.length));
      const sum = weight.reduce((n, w) => n + w, 0);
      const seconds = weight.map(w => (w / sum) * spoken);
      seconds[seconds.length - 1] += total - spoken;

      const b = loadBrand();
      const cta = plan.cta || (b?.name ? `Visit ${b.name}` : "Visit us today");
      let base, starts;
      if (look === "drawn") {
        // The drawn look: every line gets its own animated scene, recorded in this tab (no stock footage).
        const d = await drawReel({ lines: plan.lines, seconds, cta, onStep: (text, p) => setStep({ text, p }) });
        base = await buildShots({ shots: [{ url: d.url, seconds: total }], onStep: (text, p) => setStep({ text, p }) });
        URL.revokeObjectURL(d.url);
        starts = d.starts;
      } else {
      // The clips: every shot searched at once, then the AI gives each line the clip that shows it best (no repeats).
      setStep({ text: "Choosing a clip for every shot", p: 0 });
      const cr = await fetch("/api/reels/clips", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines: plan.lines, need: needWords(kind), broad: broadSearch(kind) }) });
      const picks = cr.ok ? (await cr.json()).picks || [] : [];
      const urls = new Array(plan.lines.length).fill(null);
      let done = 0;
      await Promise.all([0, 1, 2].map(async w => {   // three downloads at a time
        for (let k = w; k < plan.lines.length; k += 3) {
          const p = picks[k];
          urls[k] = p ? await downloadClip(p).catch(() => null) : null;
          setStep({ text: `Downloading the clips (${++done} of ${plan.lines.length})`, p: done / plan.lines.length });
        }
      }));
      // If the picker failed, the older way: one search per shot, skipping clips already used.
      if (!urls.some(Boolean)) {
        const used = [];
        for (const [k, l] of plan.lines.entries()) {
          setStep({ text: `Finding stock footage (${k + 1} of ${plan.lines.length})`, p: k / plan.lines.length });
          const c = await reelClip(l.query, used, needWords(kind)).catch(() => (kind ? reelClip(broadSearch(kind), used, needWords(kind)) : null)).catch(() => null);
          if (c?.page) used.push(c.page);
          urls[k] = c?.url || null;
        }
      }
      if (!urls.some(Boolean)) throw new Error("No stock footage was found for this idea. Try again in a minute.");
      // A shot with no clip borrows the one before it (or after), so the picture never goes black.
      const shots = seconds.map((s, k) => ({ seconds: s, url: urls[k] || urls.slice(0, k).reverse().find(Boolean) || urls.find(Boolean) }));

      base = await buildShots({ shots, onStep: (text, p) => setStep({ text, p }) });
      starts = base.starts;
      }
      const srcUrl = URL.createObjectURL(base.blob);
      const facts = await analyze({ srcUrl, transcribe: null, watch: null, onStep: text => setStep({ text, p: 0 }) });
      facts.clipStarts = starts; facts.clips = starts.length; facts.srcUrl = srcUrl;

      const recipe = reelRecipe({ script, voice, hook: idea.textHook, cta, emphasis: plan.emphasis || [], drawn: look === "drawn" });
      const res = await renderEdit({
        srcUrl, facts, recipe, musicUrl: "/music/upbeat.mp3", voiceUrl, broll: [], transcribe, convert: null,
        brand: b ? { color: b.color || null, name: b.name || "", logoUrl: b.logo || null } : null,
        onStep: (text, p) => setStep({ text, p }),
      });
      URL.revokeObjectURL(srcUrl);
      setOut({ blob: res.blob, url: URL.createObjectURL(res.blob), seconds: total });
      setState("done");
    } catch (e) {
      console.error(e); setMsg(e.message || "The Reel could not be made."); setState("error");
    }
  }

  async function save() {
    setState("saving"); setMsg(""); setUpPct(0);
    try {
      const name = (idea.title || "Reel").replace(/[^\p{L}\p{N} -]/gu, "").trim().slice(0, 50) + " Reel.mp4";
      const file = new File([out.blob], name, { type: "video/mp4" });
      const r = await fetch("/api/files/sign", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, size: file.size, type: file.type }) });
      const sign = await r.json();
      if (!r.ok) throw new Error(sign.error || "Could not save the Reel.");
      await send(file, sign, p => setUpPct(Math.round(p * 100)));
      window.dispatchEvent(new Event("hooksmith:files"));
      setState("saved");
    } catch (e) { setMsg(e.message); setState("done"); }
  }

  const busy = state === "making" || state === "saving";
  return (
    <div className="reelmaker">
      <div className="row">
        <button className="pbtn go" type="button" onClick={make} disabled={disabled || busy} title={disabled ? "Works on your own ideas" : undefined}>
          {state === "making" ? "Making your Reel…" : out ? "🎬 Make it again" : "🎬 Make this Reel"}
        </button>
        <label className="hint">Look{" "}
          <select className="inp mini" value={look} onChange={e => setLook(e.target.value)} disabled={busy}>
            {LOOKS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}
          </select>
        </label>
        <label className="hint">Voice{" "}
          <select className="inp mini" value={voice} onChange={e => setVoice(e.target.value)} disabled={busy}>
            {VOICES.map(([id, t]) => <option key={id} value={id}>{t}</option>)}
          </select>
        </label>
      </div>
      {state === "making" && (
        <div className="reelprog">
          <span>{step.text || "Starting"}…</span>
          <div className="bar"><i style={{ width: `${Math.round((step.p || 0) * 100)}%` }} /></div>
          <span className="hint">{look === "drawn" ? "About 1 to 2 minutes. Keep this tab open and on screen while it draws." : "About 1 to 2 minutes. Keep this tab open."}</span>
        </div>
      )}
      {out && (
        <div className="reelout">
          <video src={out.url} controls playsInline />
          <div className="row">
            {state !== "saved" && <button className="pbtn go" type="button" onClick={save} disabled={busy}>{state === "saving" ? `Saving… ${upPct}%` : "Save to Your footage"}</button>}
            <a className="pbtn" href={out.url} download={(idea.title || "Reel") + ".mp4"}>Download MP4</a>
            {state === "saved" && <a className="pbtn go" href="/instagram">Saved. Post it on Instagram →</a>}
          </div>
        </div>
      )}
      {msg && <div className="err">{msg}</div>}
    </div>
  );
}
