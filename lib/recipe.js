// The edit "recipe": the only things an edit prompt can ask for.
// The AI (or the keyword fallback) fills this in; sanitize() clamps every field,
// so nothing outside this menu ever reaches the video engine.

export const COLORS = {
  white: "#FFFFFF", yellow: "#FFE14D", pink: "#FF4D8D", red: "#FF3B3B", green: "#3BFF8A",
  blue: "#4DB8FF", orange: "#FF9A3B", purple: "#A47CFF", black: "#111111", navy: "#14213D",
};
// Caption alphabet for Hindi speech: as heard, Hindi letters (Devanagari), or Hinglish (Hindi in English letters).
export const SCRIPTS = { auto: "As spoken", hindi: "Hindi letters (देवनागरी)", hinglish: "Hinglish (Hindi in English letters)" };
export const CAPTION_STYLES = { clean: "Clean", bold: "Bold highlight", pop: "Word pop", kinetic: "Kinetic (words pop in one by one)" };
// Music composed for Hooksmith (public/music). The fixed tempo lets cuts land on the beat.
export const BUILTIN_MUSIC = {
  "builtin:upbeat": { name: "Upbeat (built-in)", url: "/music/upbeat.mp3", bpm: 118 },
  "builtin:chill": { name: "Chill lo-fi (built-in)", url: "/music/chill.mp3", bpm: 84 },
  "builtin:dramatic": { name: "Dramatic (built-in)", url: "/music/dramatic.mp3", bpm: 96 },
};
export const ASPECTS = { "9:16": "Vertical 9:16", "1:1": "Square 1:1", original: "Original shape" };
export const LOOKS = {
  none: "No colour change", warm: "Warm and golden", cool: "Cool and clean", bright: "Bright and airy",
  punchy: "Punchy: strong colour and contrast", cinematic: "Cinematic teal and orange", bw: "Black and white",
  vintage: "Vintage film", moody: "Dark and moody",
};
// Free Gemini voices for the AI voiceover.
// All 30 speak English, Hindi and many more languages; samples of each are in public/voices.
export const VOICE_LIST = [
  ["Kore", "woman", "confident"], ["Puck", "man", "upbeat"], ["Leda", "woman", "young"], ["Charon", "man", "calm"],
  ["Aoede", "woman", "breezy"], ["Fenrir", "man", "energetic"], ["Zephyr", "woman", "bright"], ["Orus", "man", "firm"],
  ["Callirrhoe", "woman", "easy-going"], ["Enceladus", "man", "breathy"], ["Autonoe", "woman", "bright"], ["Iapetus", "man", "clear"],
  ["Despina", "woman", "smooth"], ["Umbriel", "man", "easy-going"], ["Erinome", "woman", "clear"], ["Algieba", "man", "smooth"],
  ["Laomedeia", "woman", "upbeat"], ["Algenib", "man", "gravelly"], ["Achernar", "woman", "soft"], ["Rasalgethi", "man", "informative"],
  ["Gacrux", "woman", "mature"], ["Alnilam", "man", "firm"], ["Pulcherrima", "woman", "forward"], ["Schedar", "man", "even"],
  ["Vindemiatrix", "woman", "gentle"], ["Achird", "man", "friendly"], ["Sulafat", "woman", "warm"], ["Zubenelgenubi", "man", "casual"],
  ["Sadachbia", "man", "lively"], ["Sadaltager", "man", "knowledgeable"],
].map(([id, gender, style]) => ({ id, gender, style }));
export const VOICES = Object.fromEntries(VOICE_LIST.map(v => [v.id, `${v.style} ${v.gender}`]));
export const HIDE_BANDS = { none: "", lower: "lower part", middle: "middle", upper: "top" };
export const CAMERA = { none: "No camera moves", punch: "Punch-in zooms", smooth: "Slow push-ins", mixed: "Mix of punch-ins and slow push-ins" };
export const TRANSITIONS = { none: "No transitions", flash: "Flash", whip: "Whip (motion blur)", zoom: "Zoom" };
// Ready-made styles for "make 3 versions".
const withMusic = (r, file) => (r.music && BUILTIN_MUSIC[r.music.file] ? { ...r.music, file } : r.music);
export const STYLES = {
  calm: { name: "Calm and clean", apply: r => ({ ...r, zoom: "smooth", transition: "none", sfx: false, shake: false, stickers: [], captions: { ...r.captions, style: "clean" }, look: r.look === "none" || r.look === "punchy" ? "bright" : r.look, music: withMusic(r, "builtin:chill") }) },
  energetic: { name: "Energetic", apply: r => ({ ...r, zoom: "mixed", transition: "whip", sfx: true, shake: true, captions: { ...r.captions, style: "kinetic" }, look: r.look === "none" ? "punchy" : r.look, music: withMusic(r, "builtin:upbeat") }) },
  playful: { name: "Playful", apply: r => ({ ...r, zoom: "punch", transition: "flash", sfx: true, shake: true, captions: { ...r.captions, style: "pop" }, look: r.look === "none" ? "warm" : r.look, music: withMusic(r, "builtin:upbeat") }) },
};

export function defaults() {
  return {
    trim: { start: 0, end: null },
    maxLength: null,
    minLength: null,   // with a voiceover: hold the end card until at least this long (Reels: 30 s)
    removePauses: false,
    cutFillers: false,
    cuts: [],
    aspect: "original",
    fit: "crop",
    zoom: "none",
    shake: false,
    transition: "none",
    sfx: false,
    emphasis: [],
    coldOpen: null,
    broll: [],
    endCard: null,
    progressBar: false,
    ramps: [],
    stickers: [],
    circles: [],
    reveal: null,
    voiceEnhance: false,
    look: "none",
    hideOldText: "none",
    captions: { on: false, style: "bold", position: "bottom", color: "yellow", size: "medium", script: "auto" },
    brand: true,
    hook: null,
    voiceover: null,
    music: null,
    keepVoice: true,
    loudness: false,
    speed: 1,
    output: "video",
    background: "navy",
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
  out.minLength = r.minLength == null || r.minLength === "" ? null : num(r.minLength, 3, 180, null);
  out.maxLength = r.maxLength == null || r.maxLength === "" ? null : num(r.maxLength, 3, 180, null);
  out.removePauses = !!r.removePauses;
  out.cutFillers = !!r.cutFillers;
  out.cuts = (Array.isArray(r.cuts) ? r.cuts : [])
    .map(c => ({ start: num(c?.start, 0, 3600, NaN), end: num(c?.end, 0, 3600, NaN), why: text(c?.why, 60) }))
    .filter(c => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end - c.start >= 0.2)
    .slice(0, 25);
  out.aspect = pick(r.aspect, Object.keys(ASPECTS), d.aspect);
  out.fit = pick(r.fit, ["crop", "blur"], "crop");
  out.zoom = pick(r.zoom, Object.keys(CAMERA), "none");
  out.shake = !!r.shake;
  out.transition = pick(r.transition, Object.keys(TRANSITIONS), "none");
  out.sfx = !!r.sfx;
  out.emphasis = (Array.isArray(r.emphasis) ? r.emphasis : []).map(w => text(w, 24)).filter(Boolean).slice(0, 8);
  const co = r.coldOpen;
  if (co && Number.isFinite(+co.start) && Number.isFinite(+co.end) && +co.end - +co.start >= 1 && +co.end - +co.start <= 8) out.coldOpen = { start: num(co.start, 0, 3600, 0), end: num(co.end, 0, 3600, 0) };
  out.broll = (Array.isArray(r.broll) ? r.broll : [])
    .map(b => ({ query: text(b?.query, 40), at: num(b?.at, 0, 3600, NaN), seconds: num(b?.seconds, 1.5, 4, 2.5) }))
    .filter(b => b.query && Number.isFinite(b.at)).slice(0, 4);
  out.endCard = r.endCard && text(r.endCard.text, 40) ? { text: text(r.endCard.text, 40) } : null;
  out.progressBar = !!r.progressBar;
  out.ramps = (Array.isArray(r.ramps) ? r.ramps : [])
    .map(x => ({ start: num(x?.start, 0, 3600, NaN), end: num(x?.end, 0, 3600, NaN), speed: num(x?.speed, 0.5, 3, 1) }))
    .filter(x => Number.isFinite(x.start) && x.end - x.start >= 0.4 && x.speed !== 1).sort((a, b) => a.start - b.start)
    .filter((x, i, a) => !i || x.start >= a[i - 1].end).slice(0, 4);
  out.stickers = (Array.isArray(r.stickers) ? r.stickers : [])
    .map(x => ({ emoji: String(x?.emoji || "").trim().slice(0, 8), at: num(x?.at, 0, 3600, NaN), seconds: num(x?.seconds, 0.6, 2.5, 1.4) }))
    .filter(x => x.emoji && /\p{Extended_Pictographic}/u.test(x.emoji) && Number.isFinite(x.at)).slice(0, 6);
  out.circles = (Array.isArray(r.circles) ? r.circles : [])
    .map(x => ({ at: num(x?.at, 0, 3600, NaN), seconds: num(x?.seconds, 0.6, 3, 1.5), x: num(x?.x, 0.05, 0.95, 0.5), y: num(x?.y, 0.05, 0.95, 0.5) }))
    .filter(x => Number.isFinite(x.at)).slice(0, 3);
  out.reveal = r.reveal && Number.isFinite(+r.reveal.at) ? { at: num(r.reveal.at, 0, 3600, 0) } : null;
  out.voiceEnhance = !!r.voiceEnhance;
  out.look = pick(r.look, Object.keys(LOOKS), "none");
  out.hideOldText = pick(r.hideOldText, Object.keys(HIDE_BANDS), "none");
  const c = r.captions || {};
  out.captions = {
    on: !!c.on,
    style: pick(c.style, Object.keys(CAPTION_STYLES), "bold"),
    position: pick(c.position, ["bottom", "middle"], "bottom"),
    color: pick(String(c.color || "").toLowerCase(), [...Object.keys(COLORS), "brand"], "yellow"),
    size: pick(c.size, ["small", "medium", "large"], "medium"),
    script: pick(c.script, Object.keys(SCRIPTS), "auto"),
  };
  out.brand = r.brand !== false;
  if (r.hook && text(r.hook.text, 80)) {
    out.hook = {
      text: text(r.hook.text, 80),
      seconds: num(r.hook.seconds, 1, 10, 3),
      position: pick(r.hook.position, ["top", "middle"], "top"),
    };
  }
  if (r.voiceover && text(r.voiceover.script, 900).length >= 3) {
    out.voiceover = { script: text(r.voiceover.script, 900), voice: pick(r.voiceover.voice, Object.keys(VOICES), "Puck") };
  }
  if (r.music && (musicFiles.includes(r.music.file) || BUILTIN_MUSIC[r.music.file])) {
    out.music = { file: r.music.file, volume: num(r.music.volume, 0.05, 1, 0.2), duck: r.music.duck !== false };
  }
  out.keepVoice = r.keepVoice !== false;
  out.loudness = !!r.loudness;
  out.speed = num(r.speed, 0.5, 2, 1);
  out.output = pick(r.output, ["video", "audio"], "video");
  // A new voiceover replaces the old speech, so cutting the old speech's pauses would only shorten the picture.
  if (out.voiceover) { out.removePauses = false; out.cutFillers = false; out.coldOpen = null; out.voiceEnhance = false; }
  out.background = pick(String(r.background || "").toLowerCase(), Object.keys(COLORS), "navy");
  return out;
}

const fmtS = s => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : `${Math.round(s * 10) / 10} s`);
export const label = n => BUILTIN_MUSIC[n]?.name || n.replace(/^\d+-/, "").replace(/\.(mp4|mp3)$/, "").replace(/-/g, " ");

// Plain-words list of what the edit will do, for the approval step.
// facts (optional): what we know about the clip, so steps that change nothing are flagged.
export function describe(r, facts = null) {
  const out = [];
  const audioOnly = facts && !facts.hasVideo;
  const audioOut = audioOnly && r.output === "audio";
  if (audioOnly) out.push(audioOut ? "Give back a cleaned-up MP3 (no video)" : `Turn the audio into a vertical video on a ${r.background} background with a sound wave`);
  if (r.trim.start > 0 || r.trim.end != null) out.push(`Use the part from ${fmtS(r.trim.start)} to ${r.trim.end != null ? fmtS(r.trim.end) : "the end"}`);
  if (r.removePauses) out.push("Cut out the pauses between sentences (jump cuts)");
  if (r.cutFillers) out.push('Cut filler words like "um" and "uh" and repeated words');
  for (const c of r.cuts) out.push(`Cut ${fmtS(c.start)} to ${fmtS(c.end)}${c.why ? ` (${c.why})` : ""}`);
  if (r.speed !== 1) out.push(`Play it at ${r.speed}x speed`);
  if (r.maxLength) out.push(`Keep it under ${fmtS(r.maxLength)}`);
  if (!audioOnly && r.hideOldText !== "none") out.push(`Blur out the old text in the ${HIDE_BANDS[r.hideOldText]} of the video`);
  if (!audioOnly && r.aspect !== "original") {
    const already = facts && facts.w && Math.abs(facts.w / facts.h - (r.aspect === "9:16" ? 9 / 16 : 1)) < 0.03;
    out.push(already ? `Keep it ${ASPECTS[r.aspect].toLowerCase()} (it already is)` : `Make it ${ASPECTS[r.aspect].toLowerCase()}${r.fit === "blur" ? ", with a blurred background instead of cropping" : ", cropped to fill the frame"}`);
  }
  if (!audioOnly && r.look !== "none") out.push(`Colour look: ${LOOKS[r.look].toLowerCase()}`);
  if (r.coldOpen && !audioOnly) out.push(`Start with the strongest moment (${fmtS(r.coldOpen.start)} to ${fmtS(r.coldOpen.end)}), then play from the beginning`);
  if (!audioOnly && r.zoom !== "none") out.push(`Camera: ${CAMERA[r.zoom].toLowerCase()} on new sentences${r.shake ? ", with a little shake on key words" : ""}`);
  if (!audioOnly && r.transition !== "none") out.push(`${TRANSITIONS[r.transition]} transitions between sections`);
  for (const x of r.ramps) if (!audioOnly) out.push(x.speed > 1 ? `Speed through ${fmtS(x.start)} to ${fmtS(x.end)} (${x.speed}x)` : `Slow motion on ${fmtS(x.start)} to ${fmtS(x.end)} (${x.speed}x)`);
  if (r.reveal && !audioOnly) out.push(`Build up to the big moment at ${fmtS(r.reveal.at)}: a riser, the music drops out, then a hit`);
  if (r.stickers.length && !audioOnly) out.push(`Pop-up emoji: ${r.stickers.map(x => `${x.emoji} at ${fmtS(x.at)}`).join(", ")}`);
  if (r.circles.length && !audioOnly) out.push(`Circle what matters on screen at ${r.circles.map(x => fmtS(x.at)).join(", ")}`);
  for (const b of r.broll) if (!audioOnly) out.push(`Show stock footage of “${b.query}” at ${fmtS(b.at)} for ${fmtS(b.seconds)}`);
  if (r.voiceover) out.push(`Replace the words with a new AI voiceover (${VOICES[r.voiceover.voice]}): “${r.voiceover.script.length > 140 ? r.voiceover.script.slice(0, 137) + "..." : r.voiceover.script}”`);
  else if (!r.keepVoice) out.push("Remove the original sound");
  if (!audioOut && r.captions.on) out.push(`Add ${r.captions.size === "medium" ? "" : r.captions.size + " "}${CAPTION_STYLES[r.captions.style].toLowerCase()} captions in ${r.captions.color === "brand" ? "your brand colour" : r.captions.color}, ${r.captions.position === "middle" ? "in the middle" : "at the bottom"}${r.captions.script !== "auto" ? `, written in ${SCRIPTS[r.captions.script]}` : ""}`);
  if (!audioOut && r.captions.on && r.emphasis.length) out.push(`Make the key words stand out: ${r.emphasis.map(w => `“${w}”`).join(", ")}`);
  if (!audioOut && r.hook) out.push(`Show "${r.hook.text}" ${r.hook.position === "middle" ? "in the middle" : "at the top"} for the first ${fmtS(r.hook.seconds)}`);
  if (r.music) out.push(`Add ${label(r.music.file)} as music at ${Math.round(r.music.volume * 100)}% volume${r.music.duck ? ", quieter while someone talks" : ""}`);
  if (r.voiceEnhance) out.push("Studio voice: remove background noise, warmer and clearer voice");
  if (r.loudness) out.push("Make the sound clear and even (Instagram loudness)");
  if (r.sfx && !audioOut) out.push("Sound effects: whooshes on cuts and zooms, pops on key words, a hit on the hook");
  if (!audioOut && r.endCard) out.push(`End card: “${r.endCard.text}”`);
  if (!audioOut && r.progressBar) out.push("A progress bar along the top");
  if (!audioOut && r.brand && facts?.brand?.logo) out.push(`Your logo small in the corner${r.endCard ? " and big on the end card" : ""}`);
  if (facts?.clips > 1 && !audioOnly) out.push(`Join your ${facts.clips} clips into one video, in the order you picked`);
  if (!out.length) out.push("No changes: just re-save the clip");
  return out;
}

// "Make it better" style requests: a complete edit like a short-form editor would do.
export function fullEdit(r, musicFiles = []) {
  return {
    ...r, removePauses: true, cutFillers: true, aspect: "9:16", zoom: "mixed", shake: true, transition: "whip", sfx: true,
    look: r.look === "none" ? "punchy" : r.look, endCard: r.endCard || { text: "Follow for more" }, voiceEnhance: !r.voiceover,
    music: r.music || { file: "builtin:upbeat", volume: 0.16, duck: true },
    captions: { ...r.captions, on: true, style: "bold" }, loudness: true,
  };
}

// Free fallback when no AI key is set: reads common phrases from the prompt.
export function fromKeywords(prompt, musicFiles = [], prev = null) {
  const p = " " + String(prompt || "").toLowerCase() + " ";
  let r = prev ? JSON.parse(JSON.stringify(prev)) : defaults();
  const has = re => re.test(p);
  const notes = [];
  if (has(/\b(nice|nicely|better|professional|pro|viral|engaging|good edit|edit it|full edit|like an editor)\b/)) r = fullEdit(r, musicFiles);
  if (has(/\b(pause|pauses|silence|silent|gaps?|dead air|jump ?cuts?|tighten|tight)\b/)) r.removePauses = !has(/\b(keep|don'?t cut|no cut)\w* (the )?(pause|silence)/);
  if (has(/\b(um+|uh+|filler|fillers|stutter|repeated words)\b/)) r.cutFillers = true;
  if (has(/\b(vertical|9[:x/ ]16|reels?|tiktok|shorts?|portrait|story)\b/)) r.aspect = "9:16";
  if (has(/\b(square|1[:x/ ]1)\b/)) r.aspect = "1:1";
  if (has(/\b(blur|blurred|no crop|don'?t crop)\b/) && !has(/\b(blur|hide|cover)\b[^.]{0,20}\b(text|caption|subtitle)/)) r.fit = "blur";
  if (has(/\b(zoom|zooms|punch|punch-in|punch in|push-in|camera)\b/)) r.zoom = has(/\b(no|remove|without)\b[^.]{0,8}\b(zoom|camera)/) ? "none" : has(/\b(slow|smooth|subtle|gentle)\b/) ? "smooth" : "punch";
  if (has(/\bshake\b/)) r.shake = !has(/\b(no|without)\b[^.]{0,8}\bshake/);
  if (has(/\btransitions?\b/)) r.transition = has(/\b(no|remove|without)\b[^.]{0,8}\btransition/) ? "none" : has(/\bflash\b/) ? "flash" : has(/\bzoom transition/) ? "zoom" : "whip";
  if (has(/\b(sound effects?|sfx|whoosh|whooshes)\b/)) r.sfx = !has(/\b(no|remove|without)\b[^.]{0,8}\b(sound effects?|sfx)/);
  if (has(/\b(end card|end screen|outro|call to action|cta|follow for more)\b/)) r.endCard = has(/\b(no|remove)\b[^.]{0,8}\b(end card|outro)/) ? null : { text: "Follow for more" };
  if (has(/\b(noise|noisy|echo|studio|clear voice|clean (up )?the (voice|audio))\b/)) r.voiceEnhance = true;
  if (has(/\b(kinetic|animated (text|captions)|words pop)\b/)) { r.captions.on = true; r.captions.style = "kinetic"; }
  if (has(/\b(hinglish|roman hindi|hindi in english)\b/)) { r.captions.on = true; r.captions.script = "hinglish"; }
  else if (has(/\b(hindi|devanagari)\b/) || /[\u0900-\u097F]/.test(p)) { r.captions.on = true; r.captions.script = "hindi"; }
  if (has(/\b(no|remove|without|hide)\b[^.]{0,10}\b(logo|branding|watermark)\b/)) r.brand = false;
  else if (has(/\b(logo|brand|branding)\b/)) r.brand = true;
  if (has(/\bbrand colou?rs?\b/)) r.captions.color = "brand";
  if (has(/\bprogress bar\b/)) r.progressBar = !has(/\b(no|remove)\b[^.]{0,8}\bprogress bar/);
  for (const [k, re] of [["bw", /\b(black and white|b&w|bw|monochrome|grayscale)\b/], ["vintage", /\b(vintage|retro|film look|old film)\b/], ["cinematic", /\b(cinematic|movie|film)\b/],
    ["warm", /\b(warm|warmer|golden)\b/], ["cool", /\b(cool|cooler|cold|blue tone)\b/], ["bright", /\b(bright|brighter|airy)\b/], ["moody", /\b(moody|dark|darker)\b/], ["punchy", /\b(punchy|vibrant|colorful|colourful|saturated|pop of colou?r)\b/]]) {
    if (has(re)) { r.look = k; break; }
  }
  if (has(/\b(no|remove)\b[^.]{0,10}\b(filter|look|colou?r grade)/)) r.look = "none";
  if (has(/\b(hide|blur|cover|remove)\b[^.]{0,25}\b(old|existing|burned|original)?\s*(text|captions?|subtitles?)\b/) && has(/\b(old|existing|burned|original)\b/)) r.hideOldText = "lower";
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
  const q = /["“”]([^"“”]{3,900})["“”]/.exec(prompt || "");
  if (q && has(/\b(voice ?over|narrat\w*|say|says|saying|new words|change the words|script)\b/)) {
    r.voiceover = { script: q[1], voice: /\b(woman|female|girl|lady)\b/.test(p) ? "Kore" : "Puck" };
    r.captions.on = true;
  } else if (q) {
    const after = (prompt || "").slice(q.index + q[0].length, q.index + q[0].length + 30).toLowerCase();
    const secs = /(\d{1,2})\s*(s|sec|secs|seconds?)\b/.exec(after);
    r.hook = { text: q[1].slice(0, 80), seconds: secs ? Number(secs[1]) : 3, position: /\b(middle|center|centre)\b/.test(after) || has(/\bhook[^.]{0,20}\b(middle|center)\b/) ? "middle" : "top" };
  } else if (has(/\b(voice ?over|narrat\w*|change the words|new words)\b/)) {
    notes.push('For a new voiceover without an AI key, put the exact words in quotes, like: voiceover "Here are 3 tips..."');
  }
  if (has(/\b(no|remove|without)\b[^.]{0,10}\b(voice ?over|narration)/)) r.voiceover = null;
  const len = /\b(?:under|max(?:imum)?|less than|keep it|at most|only)\s*(\d{1,3})\s*(s|sec|secs|seconds?|min|minutes?)\b/.exec(p);
  if (len) r.maxLength = Number(len[1]) * (len[2].startsWith("m") ? 60 : 1);
  if (has(/\b(music|song|track|beat|background audio)\b/) && !has(/\b(no|remove|without)\b[^.]{0,10}\b(music|song)/)) {
    const named = musicFiles.find(f => p.includes(label(f).toLowerCase()));
    const other = has(/\b(change|different|another|new|swap)\b[^.]{0,12}\b(music|song|track)/) && r.music ? musicFiles.find(f => f !== r.music.file) : null;
    const mood = has(/\b(chill|lofi|lo-fi|calm|relax)\w*/) ? "builtin:chill" : has(/\b(dramatic|epic|cinematic|intense)\b/) ? "builtin:dramatic" : has(/\b(upbeat|happy|energetic|hype)\b/) ? "builtin:upbeat" : null;
    const file = named || mood || other || r.music?.file || musicFiles[0] || "builtin:upbeat";
    if (file) r.music = { file, volume: has(/\b(loud|louder)\b[^.]{0,10}music|music[^.]{0,10}\b(loud|louder)\b/) ? 0.45 : 0.2, duck: true };
    else notes.push("Music needs an MP3: upload one in Your footage first.");
  }
  if (has(/\b(no|remove|without)\b[^.]{0,10}\b(music|song)/)) r.music = null;
  if (has(/\b(mute|remove|without|no)\b[^.]{0,12}\b(original (sound|audio|voice)|voice|talking)\b/)) r.keepVoice = false;
  if (has(/\b(loud|louder|clear|clearer|normali[sz]e|level|volume)\b/)) r.loudness = true;
  const sp = /(\d(?:\.\d+)?)\s*x\b/.exec(p);
  if (sp) r.speed = Number(sp[1]);
  else if (has(/\b(faster|speed (it )?up)\b/)) r.speed = 1.15;
  else if (has(/\b(slower|slow (it )?down|slow motion)\b/)) r.speed = 0.85;
  if (has(/\b(change|replace|swap)\b[^.]{0,20}\b(person|face|man|woman|character|actor|background)\b/)) notes.push("Replacing the person or the background needs paid AI video generation, so it is not in the free version.");
  return { recipe: sanitize(r, musicFiles), notes };
}
