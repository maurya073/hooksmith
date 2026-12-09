// The edit "recipe": the only things an edit prompt can ask for.
// The AI (or the keyword fallback) fills this in; sanitize() clamps every field,
// so nothing outside this menu ever reaches the video engine.

export const COLORS = {
  white: "#FFFFFF", yellow: "#FFE14D", pink: "#FF4D8D", red: "#FF3B3B", green: "#3BFF8A",
  blue: "#4DB8FF", orange: "#FF9A3B", purple: "#A47CFF", black: "#111111",
};
export const CAPTION_STYLES = { clean: "Clean", bold: "Bold highlight", pop: "Word pop" };
export const ASPECTS = { "9:16": "Vertical 9:16", "1:1": "Square 1:1", original: "Original shape" };

export function defaults() {
  return {
    trim: { start: 0, end: null },
    maxLength: null,
    removePauses: false,
    aspect: "original",
    fit: "crop",
    captions: { on: false, style: "bold", position: "bottom", color: "yellow", size: "medium" },
    hook: null,
    music: null,
    loudness: false,
    speed: 1,
  };
}

const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const pick = (v, list, d) => (list.includes(v) ? v : d);
const text = (v, max) => String(v ?? "").replace(/[\u0000-\u001f{}\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

// musicFiles: names of the user's uploaded MP3s. Music must be one of them.
export function sanitize(r, musicFiles = []) {
  const d = defaults();
  r = r && typeof r === "object" ? r : {};
  const out = { ...d };
  const start = num(r.trim?.start, 0, 3600, 0);
  const end = r.trim?.end == null || r.trim?.end === "" ? null : num(r.trim.end, 0, 3600, null);
  out.trim = { start, end: end != null && end > start + 0.5 ? end : null };
  out.maxLength = r.maxLength == null || r.maxLength === "" ? null : num(r.maxLength, 3, 180, null);
  out.removePauses = !!r.removePauses;
  out.aspect = pick(r.aspect, Object.keys(ASPECTS), d.aspect);
  out.fit = pick(r.fit, ["crop", "blur"], "crop");
  const c = r.captions || {};
  out.captions = {
    on: !!c.on,
    style: pick(c.style, Object.keys(CAPTION_STYLES), "bold"),
    position: pick(c.position, ["bottom", "middle"], "bottom"),
    color: pick(String(c.color || "").toLowerCase(), Object.keys(COLORS), "yellow"),
    size: pick(c.size, ["small", "medium", "large"], "medium"),
  };
  if (r.hook && text(r.hook.text, 80)) {
    out.hook = {
      text: text(r.hook.text, 80),
      seconds: num(r.hook.seconds, 1, 10, 3),
      position: pick(r.hook.position, ["top", "middle"], "top"),
    };
  }
  if (r.music && musicFiles.includes(r.music.file)) {
    out.music = { file: r.music.file, volume: num(r.music.volume, 0.05, 1, 0.2), duck: r.music.duck !== false };
  }
  out.loudness = !!r.loudness;
  out.speed = num(r.speed, 0.5, 2, 1);
  return out;
}

const fmtS = s => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : `${Math.round(s * 10) / 10} s`);
const label = n => n.replace(/^\d+-/, "").replace(/\.(mp4|mp3)$/, "").replace(/-/g, " ");

// Plain-words list of what the edit will do, for the approval step.
export function describe(r) {
  const out = [];
  if (r.trim.start > 0 || r.trim.end != null) out.push(`Use the part from ${fmtS(r.trim.start)} to ${r.trim.end != null ? fmtS(r.trim.end) : "the end"}`);
  if (r.removePauses) out.push("Cut out the pauses and silent gaps");
  if (r.speed !== 1) out.push(`Play it at ${r.speed}x speed`);
  if (r.maxLength) out.push(`Keep it under ${fmtS(r.maxLength)}`);
  if (r.aspect !== "original") out.push(`Make it ${ASPECTS[r.aspect].toLowerCase()}${r.fit === "blur" ? ", with a blurred background instead of cropping" : ", cropped to fill the frame"}`);
  if (r.captions.on) out.push(`Add ${r.captions.size === "medium" ? "" : r.captions.size + " "}${CAPTION_STYLES[r.captions.style].toLowerCase()} captions in ${r.captions.color}, ${r.captions.position === "middle" ? "in the middle" : "at the bottom"}`);
  if (r.hook) out.push(`Show "${r.hook.text}" ${r.hook.position === "middle" ? "in the middle" : "at the top"} for the first ${fmtS(r.hook.seconds)}`);
  if (r.music) out.push(`Add ${label(r.music.file)} as music at ${Math.round(r.music.volume * 100)}% volume${r.music.duck ? ", quieter while someone talks" : ""}`);
  if (r.loudness) out.push("Make the sound clear and even (Instagram loudness)");
  if (!out.length) out.push("No changes: just re-save the clip");
  return out;
}

// Free fallback when no AI key is set: reads common phrases from the prompt.
export function fromKeywords(prompt, musicFiles = [], prev = null) {
  const p = " " + String(prompt || "").toLowerCase() + " ";
  const r = prev ? JSON.parse(JSON.stringify(prev)) : defaults();
  const has = re => re.test(p);
  const notes = [];
  if (has(/\b(pause|pauses|silence|silent|gaps?|dead air|jump ?cuts?)\b/)) r.removePauses = !has(/\b(keep|don'?t cut|no cut)\w* (the )?(pause|silence)/);
  if (has(/\b(vertical|9[:x/ ]16|reels?|tiktok|shorts?|portrait|story)\b/)) r.aspect = "9:16";
  if (has(/\b(square|1[:x/ ]1)\b/)) r.aspect = "1:1";
  if (has(/\b(blur|blurred|no crop|don'?t crop)\b/)) r.fit = "blur";
  if (has(/\b(captions?|subtitles?|subs|text on screen)\b/)) {
    r.captions.on = !has(/\b(no|remove|without|drop)\b[^.]{0,12}\b(captions?|subtitles?)/);
    if (has(/\b(pop|one word|word by word|single word)\b/)) r.captions.style = "pop";
    else if (has(/\b(clean|simple|minimal|small)\b/)) r.captions.style = "clean";
    else if (has(/\b(bold|highlight|karaoke|big)\b/)) r.captions.style = "bold";
    if (has(/\b(captions?|subtitles?)\b[^.,"“”]{0,25}\b(middle|center|centre)\b|\b(middle|center|centre)\b[^.,"“”]{0,15}\b(captions?|subtitles?)\b/)) r.captions.position = "middle";
    if (has(/\b(captions?|subtitles?)\b[^.,"“”]{0,25}\bbottom\b|\bbottom\b[^.,"“”]{0,15}\b(captions?|subtitles?)\b/)) r.captions.position = "bottom";
    for (const c of Object.keys(COLORS)) if (new RegExp("\\b" + c + "\\b").test(p)) { r.captions.color = c; break; }
    if (has(/\b(bigger|larger|huge|large)\b/)) r.captions.size = "large";
    if (has(/\b(smaller|tiny|little)\b/)) r.captions.size = "small";
  }
  const q = /["“”]([^"“”]{3,80})["“”]/.exec(prompt || "");
  if (q) {
    const after = (prompt || "").slice(q.index + q[0].length, q.index + q[0].length + 30).toLowerCase();
    const secs = /(\d{1,2})\s*(s|sec|secs|seconds?)\b/.exec(after);
    r.hook = { text: q[1], seconds: secs ? Number(secs[1]) : 3, position: /\b(middle|center|centre)\b/.test(after) || has(/\bhook[^.]{0,20}\b(middle|center)\b/) ? "middle" : "top" };
  }
  const len = /\b(?:under|max(?:imum)?|less than|keep it|at most|only)\s*(\d{1,3})\s*(s|sec|secs|seconds?|min|minutes?)\b/.exec(p);
  if (len) r.maxLength = Number(len[1]) * (len[2].startsWith("m") ? 60 : 1);
  if (has(/\b(music|song|track|beat|background audio)\b/) && !has(/\b(no|remove|without)\b[^.]{0,10}\b(music|song)/)) {
    const named = musicFiles.find(f => p.includes(label(f).toLowerCase()));
    const file = named || musicFiles[0];
    if (file) r.music = { file, volume: has(/\b(loud|louder)\b[^.]{0,10}music|music[^.]{0,10}\b(loud|louder)\b/) ? 0.45 : 0.2, duck: true };
    else notes.push("Music needs an MP3: upload one in Your footage first.");
  }
  if (has(/\b(no|remove|without)\b[^.]{0,10}\b(music|song)/)) r.music = null;
  if (has(/\b(loud|louder|clear|clearer|normali[sz]e|level|volume)\b/)) r.loudness = true;
  const sp = /(\d(?:\.\d+)?)\s*x\b/.exec(p);
  if (sp) r.speed = Number(sp[1]);
  else if (has(/\b(faster|speed (it )?up)\b/)) r.speed = 1.15;
  else if (has(/\b(slower|slow (it )?down|slow motion)\b/)) r.speed = 0.85;
  return { recipe: sanitize(r, musicFiles), notes };
}
