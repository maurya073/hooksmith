"use client";
// Free, in-browser video editor: runs FFmpeg (ffmpeg.wasm) on the user's own computer,
// so no paid render server is needed. Only the steps in lib/recipe.js are possible.
import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";
import { COLORS, BUILTIN_MUSIC } from "./recipe";

const CORE = "0.12.10";
const FONTS = ["Anton-Regular.ttf", "Poppins-SemiBold.ttf"];
const SFX = ["whoosh", "pop", "hit", "riser"];
const VISION = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0";
const FACE_MODEL = "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";
let engine = null, loading = null, logs = [], loadedSrc = null, sfxLoaded = false, faceDetector = null;

// Single-core ffmpeg.wasm: no special browser settings needed, works in every modern browser.
async function loadCore() {
  const f = new FFmpeg();
  f.on("log", ({ message }) => { logs.push(message); if (logs.length > 5000) logs.splice(0, 1000); });
  const base = `https://unpkg.com/@ffmpeg/core@${CORE}/dist/esm`;
  await f.load({
    coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, "text/javascript"),
    wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, "application/wasm"),
    // Plain copy of the library's worker in /public/ffmpeg: the bundler's own copy cannot load the engine.
    classWorkerURL: new URL("/ffmpeg/worker.js", window.location.origin).href,
  });
  await f.createDir("/fonts");
  for (const n of FONTS) await f.writeFile("/fonts/" + n, await fetchFile("/fonts/" + n));
  return f;
}

// Loads once (about 30 MB, cached by the browser afterwards).
export function loadEngine() {
  if (engine) return Promise.resolve(engine);
  if (!loading) loading = loadCore().then(f => (engine = f)).catch(e => { loading = null; throw e; });
  return loading;
}

// After many edits the browser engine can run out of memory and crash: start a fresh one.
export function resetEngine() {
  try { engine?.terminate(); } catch {}
  engine = null; loading = null; loadedSrc = null; sfxLoaded = false;
}
const asError = e => (e instanceof Error ? e : new Error(String(e)));
// Runs a step; if the engine crashed, restarts it and tries once more.
async function withRetry(fn) {
  try { return await fn(); }
  catch (e) {
    console.warn("editor crashed, restarting it", e);
    resetEngine();
    try { return await fn(); } catch (e2) { resetEngine(); throw asError(e2); }
  }
}

async function run(args) { logs = []; await engine.exec(args); return logs.join("\n"); }

async function loadSource(srcUrl) {
  if (loadedSrc === srcUrl) return;
  await engine.deleteFile("src").catch(() => {});
  await engine.writeFile("src", await fetchFile(srcUrl));
  loadedSrc = srcUrl;
}

async function loadSfx() {
  if (sfxLoaded) return;
  for (const n of SFX) await engine.writeFile(`sfx_${n}.mp3`, await fetchFile(`/sfx/${n}.mp3`));
  sfxLoaded = true;
}

// ---------- reading the clip ----------
function probe(log) {
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(log);
  const duration = d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0;
  // Album art inside an MP3 shows up as a "video" stream: ignore it.
  const v = /Stream #[^\n]*Video:(?![^\n]*(?:mjpeg|png)[^\n]*attached pic)[^\n]*?, (\d{2,5})x(\d{2,5})/.exec(log);
  const art = /Video: (mjpeg|png)/.test(log) && /attached pic|\(attached_pic\)/.test(log);
  let w = v ? +v[1] : 0, h = v ? +v[2] : 0;
  const rot = /rotation of (-?[\d.]+) degrees/.exec(log) || /rotate\s*:\s*(-?\d+)/.exec(log);
  if (rot && Math.abs(Math.round(+rot[1])) % 180 === 90) [w, h] = [h, w];
  return { duration, w, h, hasVideo: !!v && !art, hasAudio: /Stream #[^\n]*Audio:/.test(log) };
}

function silences(log, end) {
  const out = []; let s = null;
  for (const line of log.split("\n")) {
    const a = /silence_start: (-?[\d.]+)/.exec(line); if (a) s = Math.max(0, +a[1]);
    const b = /silence_end: ([\d.]+)/.exec(line); if (b && s != null) { out.push([s, +b[1]]); s = null; }
  }
  if (s != null) out.push([s, end]);
  return out;
}

async function extractVoice(input, name, from = 0, len = 480) {
  await run(["-hide_banner", ...(from > 0 ? ["-ss", from.toFixed(3)] : []), "-i", input, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "40k", "-t", String(Math.min(480, len)), name]);
  const a = await engine.readFile(name);
  await engine.deleteFile(name).catch(() => {});
  return new Blob([a.buffer], { type: "audio/mpeg" });
}

const toB64 = d => { let b = ""; for (let i = 0; i < d.length; i += 0x8000) b += String.fromCharCode(...d.subarray(i, i + 0x8000)); return btoa(b); };

// Where the face is, once a second (0 = left edge, 1 = right edge). Free face detector running in the browser.
async function trackFaces(duration) {
  try {
    if (!faceDetector) {
      const vision = await import(/* webpackIgnore: true */ `${VISION}/vision_bundle.mjs`);
      const files = await vision.FilesetResolver.forVisionTasks(`${VISION}/wasm`);
      faceDetector = await vision.FaceDetector.createFromOptions(files, { baseOptions: { modelAssetPath: FACE_MODEL }, runningMode: "IMAGE", minDetectionConfidence: 0.5 });
    }
    const n = Math.min(90, Math.ceil(duration));
    await run(["-hide_banner", "-i", "src", "-t", String(n), "-vf", "fps=1,scale=320:-2", "-q:v", "7", "face%03d.jpg"]);
    const out = [];
    for (let i = 1; i <= n; i++) {
      const name = `face${String(i).padStart(3, "0")}.jpg`;
      const d = await engine.readFile(name).catch(() => null);
      await engine.deleteFile(name).catch(() => {});
      if (!d) break;
      const bmp = await createImageBitmap(new Blob([d.buffer], { type: "image/jpeg" }));
      const found = faceDetector.detect(bmp).detections || [];
      const big = found.map(x => x.boundingBox).sort((a, b) => b.width * b.height - a.width * a.height)[0];
      if (big) out.push({ t: i - 0.5, x: (big.originX + big.width / 2) / bmp.width });
      bmp.close();
    }
    if (!out.length) return [];
    // Smooth it like a camera operator would: ignore small moves, never jump.
    const sm = []; let cur = out[0].x;
    for (const p of out) { if (Math.abs(p.x - cur) > 0.07) cur = cur + (p.x - cur) * 0.6; sm.push({ t: p.t, x: +cur.toFixed(3) }); }
    return sm;
  } catch (e) { console.warn("face tracking skipped", e); return []; }
}

/**
 * Looks at the clip before planning: size, sound, pauses, what is said (Groq key),
 * 3 small stills for the planner, and for wide videos where the face is.
 * Returns facts in seconds of the original clip.
 */
export function analyze(opts) { return withRetry(() => analyzeOnce(opts)); }
async function analyzeOnce({ srcUrl, transcribe, watch, clipStarts = null, onStep = () => {} }) {
  onStep("Loading the video editor (first time takes a moment)");
  await loadEngine();
  onStep("Reading your clip");
  await loadSource(srcUrl);
  const info = probe(await run(["-hide_banner", "-i", "src"]));
  if (!info.duration) throw new Error("Could not read this file. Is it a normal MP4 or MP3?");
  let quiet = [], words = [], captionsError = null, language = null;
  if (info.hasAudio) {
    onStep("Finding the pauses");
    quiet = silences(await run(["-hide_banner", "-i", "src", "-vn", "-af", "silencedetect=noise=-32dB:d=0.45", "-f", "null", "-"]), info.duration);
    if (transcribe) {
      onStep("Listening to what is said");
      try {
        if (clipStarts?.length > 1) {
          // Joined clips are heard one by one, so each clip's language is recognised (one may be Hindi, one English).
          const langs = {};
          for (const [i, a] of clipStarts.entries()) {
            const b = clipStarts[i + 1] ?? info.duration;
            if (b - a < 0.5) continue;
            const tr = (await transcribe(await extractVoice("src", "voice.mp3", a, b - a))) || [];
            words.push(...tr.map(w => ({ ...w, s: w.s + a, e: w.e + a })).filter(w => w.s < b));
            if (tr.language && tr.length) langs[tr.language] = (langs[tr.language] || 0) + tr.length;
          }
          language = Object.entries(langs).sort((x, y) => y[1] - x[1]).map(([l]) => l).join(", ") || null;
        } else { const tr = await transcribe(await extractVoice("src", "voice.mp3")); words = tr || []; language = tr?.language || null; }
      }
      catch (e) { captionsError = e.message; }
    }
  }
  const frames = []; let faces = [];
  if (info.hasVideo) {
    onStep("Looking at the picture");
    // Joined clips: one still from the middle of each clip, so the AI can tell which clips show old captions.
    const at = clipStarts?.length > 1 ? clipStarts.slice(0, 6).map((a, i) => (a + (clipStarts[i + 1] ?? info.duration)) / 2) : [0.2, 0.5, 0.8].map(t => info.duration * t);
    for (const t of at) {
      await run(["-hide_banner", "-ss", t.toFixed(2), "-i", "src", "-frames:v", "1", "-vf", "scale=320:-2", "-q:v", "6", "still.jpg"]);
      const d = await engine.readFile("still.jpg").catch(() => null);
      await engine.deleteFile("still.jpg").catch(() => {});
      if (d?.length) frames.push(toB64(d));
    }
    if (info.w > info.h * 1.05) { onStep("Finding the faces"); faces = await trackFaces(info.duration); }
  }
  let shots = null;
  if (info.hasVideo && watch) {
    // A tiny, silent copy (a few frames a second) is enough for the AI to follow what happens.
    onStep("Watching the whole video, like an editor");
    try {
      const fps = info.duration > 60 ? 1 : info.duration > 30 ? 2 : 4;
      await run(["-hide_banner", "-i", "src", "-t", "180", "-an", "-vf", `fps=${fps},scale=-2:'min(320,ih)'`, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "33", "proxy.mp4"]);
      const d = await engine.readFile("proxy.mp4");
      await engine.deleteFile("proxy.mp4").catch(() => {});
      if (d.length < 3.4 * 1024 * 1024) shots = await watch(new Blob([d.buffer], { type: "video/mp4" }), info.duration);
    } catch (e) { console.warn("watching skipped", e); }
  }
  const quietSeconds = quiet.reduce((n, [a, b]) => n + (b - a), 0);
  return { ...info, quiet, quietSeconds, words, language, captionsError, frames, faces, watch: shots };
}

// ---------- joining several clips ----------
/**
 * Joins clips into one video, in order, before editing (so every edit step works on the joined clip).
 * Every clip is fitted to the first clip's shape (a different shape sits on a blurred copy of itself),
 * 30 fps, and a silent track is added to clips without sound. Returns the joined MP4 and where each clip starts.
 */
export function joinClips(opts) { return withRetry(() => joinOnce(opts)); }
async function joinOnce({ urls, onStep = () => {} }) {
  onStep("Loading the video editor (first time takes a moment)", 0);
  await loadEngine();
  loadedSrc = null;
  const infos = [];
  for (const [i, u] of urls.entries()) {
    onStep(`Reading clip ${i + 1} of ${urls.length}`, 0);
    await engine.writeFile(`join${i}`, await fetchFile(u));
    const info = probe(await run(["-hide_banner", "-i", `join${i}`]));
    if (!info.duration || !info.hasVideo) throw new Error(`Clip ${i + 1} is not a video that can be joined.`);
    infos.push(info);
  }
  // The first clip sets the shape; the long side is kept at 1920 or less so phones' 4K clips stay fast.
  const f0 = infos[0], k = Math.min(1, 1920 / Math.max(f0.w, f0.h));
  const W = even(f0.w * k), H = even(f0.h * k);
  const g = [], ins = [];
  infos.forEach((info, i) => {
    ins.push("-i", `join${i}`);
    const same = Math.abs(info.w / info.h - W / H) < 0.03;
    if (same) g.push(`[${i}:v]scale=${W}:${H},fps=30,setsar=1,format=yuv420p[v${i}]`);
    else g.push(`[${i}:v]split[a${i}][b${i}]`, `[a${i}]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=24:4[bg${i}]`,
      `[b${i}]scale=${W}:${H}:force_original_aspect_ratio=decrease[fg${i}]`, `[bg${i}][fg${i}]overlay=(W-w)/2:(H-h)/2,fps=30,setsar=1,format=yuv420p[v${i}]`);
    if (info.hasAudio) g.push(`[${i}:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:${info.duration.toFixed(3)},asetpts=PTS-STARTPTS[s${i}]`);
    else g.push(`anullsrc=r=48000:cl=stereo,atrim=0:${info.duration.toFixed(3)}[s${i}]`);
  });
  g.push(`${infos.map((_, i) => `[v${i}][s${i}]`).join("")}concat=n=${infos.length}:v=1:a=1[v][a]`);
  const total = infos.reduce((n, x) => n + x.duration, 0);
  const prog = ({ time }) => { const t = time / 1e6; if (t > 0) onStep("Joining your clips", Math.min(0.99, t / total)); };
  engine.on("progress", prog);
  let code;
  try { code = await engine.exec(["-hide_banner", ...ins, "-filter_complex", g.join(";"), "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "joined.mp4"]); }
  finally { engine.off("progress", prog); }
  for (const [i] of urls.entries()) await engine.deleteFile(`join${i}`).catch(() => {});
  if (code !== 0) { console.error("join failed", logs.slice(-15).join("\n")); throw new Error("Could not join these clips. Try fewer or shorter clips."); }
  const d = await engine.readFile("joined.mp4");
  await engine.deleteFile("joined.mp4").catch(() => {});
  const starts = []; let acc = 0;
  for (const info of infos) { starts.push(+acc.toFixed(3)); acc += info.duration; }
  onStep("Joined", 1);
  return { blob: new Blob([d.buffer], { type: "video/mp4" }), starts, duration: acc };
}

// ---------- a faceless Reel from stock shots ----------
/**
 * Lays stock clips end to end as one silent vertical video: shot i fills exactly shots[i].seconds
 * (a clip shorter than its slot loops). The Reel engine then adds the voice, captions and the rest with renderEdit.
 * shots: [{url, seconds}]. Returns the MP4 and where each shot starts.
 */
export function buildShots(opts) { return withRetry(() => buildShotsOnce(opts)); }
async function buildShotsOnce({ shots, W = 720, H = 1280, onStep = () => {} }) {
  onStep("Loading the video editor (first time takes a moment)", 0);
  await loadEngine();
  loadedSrc = null;
  const ins = [], g = [];
  for (const [i, s] of shots.entries()) {
    onStep(`Preparing shot ${i + 1} of ${shots.length}`, 0);
    await engine.writeFile(`shot${i}`, await fetchFile(s.url));
    ins.push("-stream_loop", "-1", "-i", `shot${i}`);
    // Fill the frame (no black bars), 30 fps, then cut to the shot's length.
    g.push(`[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=30,setsar=1,format=yuv420p,trim=duration=${s.seconds.toFixed(3)},setpts=PTS-STARTPTS[v${i}]`);
  }
  g.push(`${shots.map((_, i) => `[v${i}]`).join("")}concat=n=${shots.length}:v=1:a=0[v]`);
  const total = shots.reduce((n, s) => n + s.seconds, 0);
  const prog = ({ time }) => { const t = time / 1e6; if (t > 0) onStep("Cutting the shots together", Math.min(0.99, t / total)); };
  engine.on("progress", prog);
  let code;
  try { code = await engine.exec(["-hide_banner", ...ins, "-filter_complex", g.join(";"), "-map", "[v]", "-t", total.toFixed(3), "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "shots.mp4"]); }
  finally { engine.off("progress", prog); }
  for (const [i] of shots.entries()) await engine.deleteFile(`shot${i}`).catch(() => {});
  if (code !== 0) { console.error("shots failed", logs.slice(-15).join("\n")); throw new Error("Could not cut the stock shots together."); }
  const d = await engine.readFile("shots.mp4");
  await engine.deleteFile("shots.mp4").catch(() => {});
  const starts = []; let acc = 0;
  for (const s of shots) { starts.push(+acc.toFixed(3)); acc += s.seconds; }
  return { blob: new Blob([d.buffer], { type: "video/mp4" }), starts, duration: acc };
}

// The creator's logo, redrawn in the browser as a PNG (any image type works; very large logos are shrunk).
async function logoPng(url) {
  const img = await createImageBitmap(await (await fetch(url)).blob());
  const k = Math.min(1, 600 / Math.max(img.width, img.height));
  const cv = document.createElement("canvas"); cv.width = Math.max(2, Math.round(img.width * k)); cv.height = Math.max(2, Math.round(img.height * k));
  cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
  img.close();
  const b = await new Promise(res => cv.toBlob(res, "image/png"));
  return { data: new Uint8Array(await b.arrayBuffer()), w: cv.width, h: cv.height };
}

// Hindi captions: words in another alphabet than the one asked for are rewritten (timings stay).
const DEVA = /[\u0900-\u097F]/, ARABIC = /[\u0600-\u06FF]/, NONLATIN = /[^\u0000-\u024F\u2000-\u206F\u20A0-\u20CF]/;
function scriptTarget(r, words, language) {
  const txt = words.map(w => w.w).join(" ");
  const hindiHeard = /hindi|urdu|^hi$|^ur$/i.test(language || "") || DEVA.test(txt) || ARABIC.test(txt);
  if (r.captions.script === "hindi") return hindiHeard && (ARABIC.test(txt) || /[a-z]{3}/i.test(txt)) ? "hindi" : null;
  if (r.captions.script === "hinglish") return NONLATIN.test(txt) ? "hinglish" : null;
  // As spoken: Hindi heard as Urdu script is written in Hindi letters, since that is what Hindi speakers read.
  return ARABIC.test(txt) && /hindi|urdu|^hi$|^ur$/i.test(language || "") ? "hindi" : null;
}

// ---------- deciding what to keep ----------
const FILLER = /^(u+m+|u+h+m*|e+r+m*|a+h+|hmm+|mm+|uh-huh)[,.!?]*$/i;
const norm = w => String(w).toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");

// Parts of the original to remove, each tagged with why. Seconds of the original clip.
function removals(facts, r, t0, t1) {
  const out = [];
  const words = facts.words || [];
  if (r.removePauses) {
    const pad = 0.12;
    // Joined clips are handled one by one: a clip where nobody talks (product shots, B-roll) is kept, not cut as one long pause.
    const ranges = facts.clipStarts?.length > 1 ? facts.clipStarts.map((a, i) => [Math.max(t0, a), Math.min(t1, facts.clipStarts[i + 1] ?? t1)]) : [[t0, t1]];
    for (const [c0, c1] of ranges) {
      if (c1 - c0 < 0.3) continue;
      const cw = words.filter(w => w.s >= c0 - 0.05 && w.s < c1);
      if (ranges.length > 1 && cw.length < 2) continue;
      for (const [a, b] of facts.quiet || []) { const x = Math.max(a, c0), y = Math.min(b, c1); if (y - x - 2 * pad >= 0.25) out.push([x + pad, y - pad, "pause"]); }
      // Pauses with music under them are not silent, so also use the gaps between spoken words.
      for (let i = 0; i + 1 < cw.length; i++) {
        const a = cw[i].e + pad, b = cw[i + 1].s - pad;
        if (b - a >= 0.3) out.push([a, b, "pause"]);
      }
      if (cw.length) {
        if (cw[0].s - 0.2 - c0 >= 0.4) out.push([c0, cw[0].s - 0.2, "pause"]);
        const last = cw[cw.length - 1].e + 0.35;
        if (c1 - last >= 0.6) out.push([last, c1, "pause"]);
      }
    }
  }
  if (r.cutFillers) {
    words.forEach((w, i) => {
      const next = words[i + 1];
      const repeat = next && norm(w.w) && norm(w.w) === norm(next.w) && norm(w.w).length <= 6;
      if (FILLER.test(w.w.trim()) || repeat) out.push([w.s - 0.04, repeat ? next.s - 0.02 : w.e + 0.04, "filler"]);
    });
  }
  for (const c of r.cuts || []) out.push([c.start, c.end, "cut"]);
  return out.map(([a, b, k]) => [Math.max(t0, a), Math.min(t1, b), k]).filter(([a, b]) => b - a > 0.05).sort((x, y) => x[0] - y[0]);
}

function keepParts(facts, r) {
  const t0 = Math.min(r.trim.start, Math.max(0, facts.duration - 0.5));
  const t1 = r.trim.end != null ? Math.min(r.trim.end, facts.duration) : facts.duration;
  const rem = removals(facts, r, t0, t1);
  let parts = []; let cur = t0;
  for (const [a, b] of rem) {
    if (a > cur) parts.push([cur, a]);
    cur = Math.max(cur, b);
  }
  if (t1 > cur) parts.push([cur, t1]);
  parts = parts.filter(([a, b]) => b - a >= 0.15);
  if (!parts.length) parts = [[t0, t1]];
  if (r.maxLength) {
    let left = r.maxLength * r.speed; const cut = [];
    for (const [a, b] of parts) { if (left <= 0.05) break; const e = Math.min(b, a + left); cut.push([a, e]); left -= e - a; }
    parts = cut;
  }
  const kept = parts.reduce((n, [a, b]) => n + (b - a), 0);
  const by = { pause: 0, filler: 0, cut: 0 }; let fillers = 0;
  let last = t0;
  for (const [a, b, k] of rem) { const s = Math.max(a, last); if (b > s) { by[k] += b - s; last = b; } if (k === "filler") fillers++; }
  // Joins after a removed stretch the AI chose: good places for a transition.
  const bigCuts = rem.filter(([a, b, k]) => k === "cut" && b - a > 0.5).map(([a, b]) => b);
  return { parts, kept, removed: by, fillers, bigCuts };
}

// Source second -> second of the main part of the edit (before speed and cold open), or null if cut.
function mapTime(parts, s) {
  let acc = 0;
  for (const [a, b] of parts) { if (s >= a && s <= b) return acc + (s - a); acc += b - a; }
  return null;
}

// Second of the main part -> source second (the reverse of mapTime).
function unmapTime(parts, m) {
  let acc = 0;
  for (const [a, b] of parts) { if (m <= acc + (b - a)) return a + Math.max(0, m - acc); acc += b - a; }
  return parts.length ? parts[parts.length - 1][1] : 0;
}
// Speed ramps as spans of the main part: [start, end, speed].
function rampSpans(parts, ramps) {
  const out = [];
  for (const rp of ramps || []) {
    let acc = 0;
    for (const [a, b] of parts) {
      const s = Math.max(a, rp.start), e = Math.min(b, rp.end);
      if (e - s >= 0.3) out.push([acc + s - a, acc + e - a, rp.speed]);
      acc += b - a;
    }
  }
  out.sort((x, y) => x[0] - y[0]);
  const m = [];
  for (const x of out) { const l = m[m.length - 1]; if (l && Math.abs(l[1] - x[0]) < 0.01 && l[2] === x[2]) l[1] = x[1]; else if (!l || x[0] >= l[1]) m.push([...x]); }
  return m;
}
// Main-part second -> second after the ramps, and back.
const warp = (spans, m) => spans.reduce((t, [a, b, s]) => t + (1 / s - 1) * Math.min(Math.max(m - a, 0), b - a), m);
function unwarp(spans, t) { let lo = 0, hi = t * 4 + 10; for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (warp(spans, mid) < t) lo = mid; else hi = mid; } return (lo + hi) / 2; }
const atempo = s => (s === 1 ? "" : s > 2 ? `,atempo=2,atempo=${(s / 2).toFixed(4)}` : `,atempo=${s}`);

function remap(words, parts, speed, offset = 0, wf = m => m) {
  const out = [];
  for (const w of words) {
    let mid = mapTime(parts, (w.s + w.e) / 2);
    if (mid == null) continue;
    mid = wf(mid);
    const half = (w.e - w.s) / 2;
    out.push({ w: w.w, s: (offset + mid - half) / speed, e: (offset + mid + half) / speed });
  }
  return out;
}

// ---------- captions, hook and end card (an .ass subtitle file) ----------
const assColor = hex => { const h = hex.replace("#", ""); return `&H00${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase(); };
const ts = s => { s = Math.max(0, s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return `${h}:${String(m).padStart(2, "0")}:${x.toFixed(2).padStart(5, "0")}`; };
const clean = t => String(t).replace(/[{}\\\n\r]/g, "").trim();

function chunk(words, maxWords, maxChars) {
  const out = []; let cur = [];
  for (const w of words) {
    const len = cur.reduce((n, x) => n + x.w.length + 1, 0) + w.w.length;
    const gap = cur.length ? w.s - cur[cur.length - 1].e : 0;
    if (cur.length && (cur.length >= maxWords || len > maxChars || gap > 0.6 || /[.!?]$/.test(cur[cur.length - 1].w))) { out.push(cur); cur = []; }
    cur.push(w);
  }
  if (cur.length) out.push(cur);
  return out;
}

const isKey = (r, w) => r.emphasis.some(e => norm(e) && norm(e) === norm(w));

function buildAss(W, H, r, words, total, capHex = COLORS[r.captions.color] || COLORS.yellow) {
  let u = Math.min(W / 720, H / 1280); if (W > H) u *= 1.35;
  const cu = u * ({ small: 0.78, medium: 1, large: 1.3 }[r.captions.size] || 1);
  const c = assColor(capHex), white = assColor("#FFFFFF"), black = assColor("#000000");
  const k = assColor(capHex.toUpperCase() === COLORS.yellow ? COLORS.pink : COLORS.yellow); // key-word colour
  const mv = Math.round(H * (r.captions.position === "middle" ? 0 : 0.16));
  const al = r.captions.position === "middle" ? 5 : 2, ml = Math.round(W * 0.08);
  const st = {
    clean: `Style: Cap,Poppins SemiBold,${Math.round(44 * cu)},${white},${white},${black},&H80000000,0,0,0,0,100,100,0,0,1,${(3 * u).toFixed(1)},${(1.5 * u).toFixed(1)},${al},${ml},${ml},${mv},1`,
    bold: `Style: Cap,Anton,${Math.round(80 * cu)},${white},${white},${black},&H80000000,0,0,0,0,100,100,1,0,1,${(5 * u).toFixed(1)},${(2 * u).toFixed(1)},${al},${ml},${ml},${mv},1`,
    kinetic: `Style: Cap,Anton,${Math.round(88 * cu)},${white},${white},${black},&H80000000,0,0,0,0,100,100,1,0,1,${(5.5 * u).toFixed(1)},${(2.5 * u).toFixed(1)},${al},${ml},${ml},${mv},1`,
    pop: `Style: Cap,Anton,${Math.round(104 * cu)},${c},${c},${black},&H80000000,0,0,0,0,100,100,1,0,1,${(6 * u).toFixed(1)},${(2.5 * u).toFixed(1)},${al},${ml},${ml},${mv},1`,
  }[r.captions.style].replace(/^Style: Cap,Anton,/, NONLATIN.test(words.map(w => w.w).join(" ")) ? "Style: Cap,Poppins SemiBold," : "Style: Cap,Anton,");
  const hookAl = r.hook?.position === "middle" ? 5 : 8;
  const fontFor = t => (NONLATIN.test(t || "") ? "Poppins SemiBold" : "Anton");
  const hook = `Style: Hook,${fontFor(r.hook?.text)},${Math.round(84 * u)},${black},${black},${c},${c},0,0,0,0,100,100,1,0,3,${(14 * u).toFixed(1)},0,${hookAl},${ml},${ml},${Math.round(H * 0.11)},1`;
  const end = `Style: End,${fontFor(r.endCard?.text)},${Math.round(92 * u)},${white},${white},${black},&H80000000,0,0,0,0,100,100,1,0,1,${(5 * u).toFixed(1)},${(2 * u).toFixed(1)},5,${ml},${ml},0,1`;
  const big = "\\fscx125\\fscy125";
  const ev = [];
  const capEnd = r.endCard ? Math.max(0, total - (r.endHold || 2.4)) : total;
  const cw = words.filter(w => w.s < capEnd);
  if (r.captions.on && cw.length) {
    if (r.captions.style === "clean") {
      const ch = chunk(cw, 6, 30);
      ch.forEach((g, i) => {
        const e = Math.min(ch[i + 1] ? ch[i + 1][0].s : capEnd, g[g.length - 1].e + 0.4);
        ev.push(`Dialogue: 1,${ts(g[0].s)},${ts(e)},Cap,,0,0,0,,${g.map(x => (isKey(r, x.w) ? `{\\c${k}}${clean(x.w)}{\\c${white}}` : clean(x.w))).join(" ")}`);
      });
    } else if (r.captions.style === "bold") {
      const ch = chunk(cw, 3, 18);
      ch.forEach((g, i) => {
        const gEnd = Math.min(ch[i + 1] ? ch[i + 1][0].s : capEnd, g[g.length - 1].e + 0.4);
        g.forEach((w, j) => {
          const s = j === 0 ? g[0].s : w.s, e = g[j + 1] ? g[j + 1].s : gEnd;
          if (e <= s) return;
          const line = g.map((x, n) => {
            const key = isKey(r, x.w);
            const col = n === j ? (key ? k : c) : key ? k : white;
            return `{\\c${col}${key ? big : "\\fscx100\\fscy100"}}` + clean(x.w).toUpperCase();
          }).join(" ");
          ev.push(`Dialogue: 1,${ts(s)},${ts(e)},Cap,,0,0,0,,${line}`);
        });
      });
    } else if (r.captions.style === "kinetic") {
      // Words appear one by one as they are said, each popping in; the line stays put (hidden words keep their place).
      const ch = chunk(cw, 4, 22);
      ch.forEach((g, i) => {
        const gEnd = Math.min(ch[i + 1] ? ch[i + 1][0].s : capEnd, g[g.length - 1].e + 0.45);
        g.forEach((w, j) => {
          const s = w.s, e = g[j + 1] ? g[j + 1].s : gEnd;
          if (e <= s) return;
          const line = g.map((x, n) => {
            const key = isKey(r, x.w);
            if (n > j) return `{\\alpha&HFF&\\fscx100\\fscy100}` + clean(x.w).toUpperCase();
            const col = key ? k : n === j ? c : white;
            const pop = n === j ? `\\fscx55\\fscy55\\t(0,110,${key ? big : "\\fscx100\\fscy100"})` : key ? big : "\\fscx100\\fscy100";
            return `{\\alpha&H00&\\c${col}${pop}}` + clean(x.w).toUpperCase();
          }).join(" ");
          ev.push(`Dialogue: 1,${ts(s)},${ts(e)},Cap,,0,0,0,,${line}`);
        });
      });
    } else {
      cw.forEach((w, i) => {
        const e = Math.min(cw[i + 1] ? cw[i + 1].s : capEnd, w.e + 0.5);
        if (e <= w.s) return;
        const key = isKey(r, w.w);
        ev.push(`Dialogue: 1,${ts(w.s)},${ts(e)},Cap,,0,0,0,,{\\fscx70\\fscy70\\t(0,90,${key ? "\\fscx135\\fscy135" : "\\fscx100\\fscy100"})${key ? `\\c${k}` : ""}}${clean(w.w).toUpperCase()}`);
      });
    }
  }
  if (r.hook) ev.push(`Dialogue: 2,${ts(0)},${ts(Math.min(r.hook.seconds, total))},Hook,,0,0,0,,{\\fad(150,250)\\fscx80\\fscy80\\t(0,160,\\fscx100\\fscy100)}${clean(r.hook.text)}`);
  if (r.endCard) ev.push(`Dialogue: 3,${ts(capEnd)},${ts(total)},End,,0,0,0,,{\\fad(250,0)\\fscx60\\fscy60\\t(0,220,\\fscx100\\fscy100)}${clean(r.endCard.text).toUpperCase()}`);
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
${st}
${hook}
${end}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${ev.join("\n")}
`;
}

// ---------- the edit ----------
const LOOK_FILTERS = {
  warm: "colorbalance=rs=0.08:gs=0.02:bs=-0.08:rm=0.05:bm=-0.05,eq=saturation=1.12",
  cool: "colorbalance=rs=-0.06:bs=0.08:bm=0.05,eq=saturation=1.05",
  bright: "eq=brightness=0.05:contrast=1.05:saturation=1.15:gamma=1.08",
  punchy: "eq=contrast=1.15:saturation=1.35,unsharp=5:5:0.6",
  cinematic: "eq=contrast=1.1:saturation=0.9,colorbalance=rs=-0.06:bs=0.06:rh=0.08:bh=-0.06,vignette=PI/5",
  bw: "hue=s=0,eq=contrast=1.15",
  vintage: "curves=preset=vintage,eq=saturation=0.85,vignette=PI/4",
  moody: "eq=brightness=-0.04:contrast=1.15:saturation=0.75,vignette=PI/4",
};
const BANDS = { lower: [0.56, 0.27], middle: [0.38, 0.25], upper: [0.05, 0.22] };
const even = n => Math.max(2, Math.round(n / 2) * 2);
function frameSize(facts, r) {
  if (!facts.hasVideo) return r.aspect === "1:1" ? [720, 720] : [720, 1280];
  if (r.aspect === "9:16") return [720, 1280];
  if (r.aspect === "1:1") return [720, 720];
  const s = Math.min(1, 1280 / Math.max(facts.w, facts.h));
  return [even(facts.w * s), even(facts.h * s)];
}
const between = parts => parts.map(([a, b]) => `between(t,${a.toFixed(3)},${b.toFixed(3)})`).join("+");
const durationOf = log => { const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(log); return d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0; };

// Spreads the words of a script over the voice, for captions when no word timings are available.
function estimateWords(script, dur) {
  const ws = script.split(/\s+/).filter(Boolean); const total = ws.reduce((n, w) => n + w.length + 2, 0); let t = 0.1;
  return ws.map(w => { const d = ((w.length + 2) / total) * (dur - 0.2); const o = { w, s: t, e: t + d * 0.9 }; t += d; return o; });
}

// Follow the face: a crop x position that moves with it, as an FFmpeg expression of source time t.
function faceCropX(faces, cw, offset) {
  const pts = faces.length > 40 ? faces.filter((_, i) => i % Math.ceil(faces.length / 40) === 0) : faces;
  const pos = x => `${x}*iw-${cw}/2`;
  let e = pos(pts[pts.length - 1].x);
  for (let i = pts.length - 2; i >= 0; i--) {
    const a = pts[i], b = pts[i + 1];
    const lerp = `(${a.x}+(${b.x}-${a.x})*(T-${a.t})/${(b.t - a.t).toFixed(2)})`;
    e = `if(lt(T,${b.t}),${pos(lerp)},${e})`;
  }
  e = `if(lt(T,${pts[0].t}),${pos(pts[0].x)},${e})`;
  e = e.replaceAll("T", `(t+${offset.toFixed(3)})`);
  return `max(0,min(iw-${cw},${e}))`;
}

// Times (seconds of the finished video) where the camera changes: joins and new sentences, at least 1.5 s apart.
function cameraCuts(marks, total, fill = true) {
  marks = [...marks].sort((a, b) => a - b);
  const out = []; let last = 0;
  for (const t of marks) if (t - last >= 1.5 && total - t >= 1) { out.push(t); last = t; }
  if (!out.length && fill) for (let t = 3; t < total - 1; t += 3) out.push(t);
  return out;
}

// Free emoji art (Google's Noto Emoji, Apache 2.0) for pop-up stickers. Returns PNG bytes, or throws.
async function emojiPng(e) {
  const cp = [...e].map(c => c.codePointAt(0).toString(16)).filter(h => h !== "fe0f").join("_");
  const r = await fetch(`https://fonts.gstatic.com/s/e/notoemoji/latest/${cp}/512.png`);
  const d = new Uint8Array(await r.arrayBuffer());
  if (!r.ok || d[0] !== 0x89 || d[1] !== 0x50) throw new Error("no emoji image");
  return d;
}
// A hand-drawn red circle, drawn in the browser.
async function circlePng() {
  const n = 512, cv = document.createElement("canvas"); cv.width = cv.height = n;
  const x = cv.getContext("2d");
  x.strokeStyle = "#FF2A2A"; x.lineWidth = 30; x.lineCap = "round"; x.shadowColor = "rgba(0,0,0,0.45)"; x.shadowBlur = 10;
  x.beginPath();
  for (let i = 0; i <= 120; i++) {
    const a = -Math.PI * 0.6 + (i / 120) * Math.PI * 2.15, wob = 1 + 0.035 * Math.sin(i * 0.31) + 0.02 * Math.sin(i * 0.9);
    const rx = n * 0.42 * wob * (1 + (i / 120) * 0.04), ry = n * 0.36 * wob;
    const px = n / 2 + rx * Math.cos(a), py = n / 2 + ry * Math.sin(a);
    i ? x.lineTo(px, py) : x.moveTo(px, py);
  }
  x.stroke();
  const b = await new Promise(res => cv.toBlob(res, "image/png"));
  return new Uint8Array(await b.arrayBuffer());
}

/**
 * facts: from analyze(). recipe: from lib/recipe.js. musicUrl / voiceUrl: chosen MP3 / AI voiceover (WAV) or null.
 * broll: [{url, at, seconds}] stock clips already fetched. onStep(text, fraction) reports progress.
 * Returns { blob, duration, size, report, kind: "video" | "audio" }.
 */
export function renderEdit(opts) { return withRetry(() => renderOnce(opts)); }
async function renderOnce({ srcUrl, facts, recipe: r, musicUrl, voiceUrl, broll = [], transcribe, convert, brand = null, onStep = () => {} }) {
  const useBrand = r.brand && brand;
  const capHex = r.captions.color === "brand" && useBrand?.color ? useBrand.color : COLORS[r.captions.color] || COLORS.yellow;
  onStep("Loading the video editor", 0);
  await loadEngine();
  await loadSource(srcUrl);
  const audioOut = !facts.hasVideo && r.output === "audio";
  const video = !audioOut;
  const sp = r.speed;
  const { parts, kept, removed, fillers, bigCuts } = keepParts(facts, r);
  const spans = video && facts.hasVideo ? rampSpans(parts, r.ramps) : [];
  const mainDur = warp(spans, kept);
  // Cold open: the strongest moment first, from a second copy of the clip (so nothing has to wait in memory).
  let cold = null;
  if (video && facts.hasVideo && r.coldOpen && !r.voiceover) {
    const a = Math.max(0, Math.min(r.coldOpen.start, facts.duration - 1)), b = Math.min(r.coldOpen.end, facts.duration);
    if (b - a >= 1) cold = [a, b];
  }
  const coldDur = cold ? cold[1] - cold[0] : 0;
  let total = (coldDur + mainDur) / sp;
  let endHold = 2.4;   // seconds the end card stays on screen
  const vidTotal = total;
  const outAt = s => { const m = mapTime(parts, s); return m == null ? null : (coldDur + warp(spans, m)) / sp; };
  const inputs = ["-i", "src"]; let nextInput = 1;
  const g = [];
  const sel = between(parts);
  let coldIn = null;
  if (cold) { coldIn = nextInput++; inputs.push("-ss", cold[0].toFixed(3), "-t", coldDur.toFixed(3), "-i", "src"); }

  // ----- sound -----
  let a = null, words = [], voiceIn = null;
  if (r.voiceover && voiceUrl) {
    onStep("Adding the new voiceover", 0);
    await engine.writeFile("voice.wav", await fetchFile(voiceUrl));
    const vd = durationOf(await run(["-hide_banner", "-i", "voice.wav"]));
    total = Math.min(r.maxLength || 600, Math.max(r.minLength || 0, vd + 0.4));
    endHold = Math.max(2.4, total - vd + 2.0);   // a short voice: the end card fills the rest, from just before the voice ends
    if (transcribe && video) {
      try { words = ((await transcribe(await extractVoice("voice.wav", "v16.mp3"), /[\u0900-\u097F]/.test(r.voiceover.script) ? "hi" : undefined)) || []).map(w => ({ ...w, s: w.s + 0.1, e: w.e + 0.1 })); } catch {}
    }
    if (!words.length) words = estimateWords(r.voiceover.script, vd).map(w => ({ ...w, s: w.s + 0.1, e: w.e + 0.1 }));
    voiceIn = nextInput++; inputs.push("-i", "voice.wav");
    g.push(`[${voiceIn}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=100|100,apad[vo0]`); a = "vo0";
  } else if (facts.hasAudio && r.keepVoice) {
    g.push(`[0:a]aresample=48000,aformat=channel_layouts=stereo,aselect='${sel}',asetpts=N/SR/TB[am]`);
    if (spans.length) {
      // Speed ramps: the same stretches of sound play faster or slower (and a little quieter).
      const segs = []; let c = 0;
      for (const [x, y, q] of spans) { if (x > c + 0.01) segs.push([c, x, 1]); segs.push([x, y, q]); c = y; }
      if (kept > c + 0.01) segs.push([c, kept, 1]);
      g.push(`[am]asplit=${segs.length}${segs.map((_, i) => `[ra${i}]`).join("")}`);
      segs.forEach(([x, y, q], i) => g.push(`[ra${i}]atrim=start=${x.toFixed(3)}:end=${y.toFixed(3)},asetpts=PTS-STARTPTS${atempo(q)}${q === 1 ? "" : ",volume=0.6"}[rb${i}]`));
      g.push(`${segs.map((_, i) => `[rb${i}]`).join("")}concat=n=${segs.length}:v=0:a=1[amr]`);
    }
    const amain = spans.length ? "amr" : "am";
    if (cold) {
      g.push(`[${coldIn}:a]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS[ac]`, `[ac][${amain}]concat=n=2:v=0:a=1[acat]`);
      a = "acat";
    } else a = amain;
    if (sp !== 1) { g.push(`[${a}]atempo=${sp}[asp]`); a = "asp"; }
    const coldWords = cold ? (facts.words || []).filter(w => w.s >= cold[0] && w.e <= cold[1] + 0.05).map(w => ({ w: w.w, s: (w.s - cold[0]) / sp, e: (w.e - cold[0]) / sp })) : [];
    words = [...coldWords, ...remap(facts.words || [], parts, sp, coldDur, m => warp(spans, m))];
    if (r.voiceEnhance) {
      // Studio voice: cut rumble and hiss, a little warmth out of the mud, presence in, gentle compression.
      g.push(`[${a}]highpass=f=80,afftdn=nf=-25:nr=10,equalizer=f=250:t=q:w=1.2:g=-2,equalizer=f=3500:t=q:w=1.5:g=3,acompressor=threshold=0.08:ratio=3:attack=8:release=120:makeup=1.5[ve]`);
      a = "ve";
    }
  }
  // Captions never overlap: words in time order, each one ending before the next begins.
  words = words.filter(w => w.e > w.s).sort((x, y) => x.s - y.s).map((w, i, l) => (l[i + 1] && w.e > l[i + 1].s ? { ...w, e: Math.max(w.s + 0.05, l[i + 1].s) } : w));
  let scriptNote = null;
  const to = video && r.captions.on && words.length && convert ? scriptTarget(r, words, facts.language) : null;
  if (to) {
    onStep(to === "hindi" ? "Writing the captions in Hindi letters" : "Writing the captions in Hinglish", 0);
    try {
      const got = await convert(words.map(w => w.w), to);
      if (got?.length === words.length) { words = words.map((w, i) => ({ ...w, w: got[i] })); scriptNote = to; }
    } catch (e) { console.warn("caption alphabet unchanged", e); }
  }
  // The picture is slowed (to 0.7x at most) when a new voice is longer than it.
  const slow = total > vidTotal + 0.05 ? Math.max(0.7, vidTotal / total) : 1;
  // Second of the finished video showing source second s; a moment that was cut moves to the next kept part.
  const picAt = s => {
    let t = outAt(s);
    if (t == null) { const nx = parts.find(([x]) => x >= s); if (!nx) return null; t = outAt(nx[0]); }
    return t == null ? null : t / slow;
  };
  const revealT = video && facts.hasVideo && r.reveal ? picAt(r.reveal.at) : null;
  if (a && r.loudness) { g.push(`[${a}]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[ln]`); a = "ln"; }
  if (r.music && musicUrl) {
    onStep("Adding your music", 0);
    await engine.writeFile("music.mp3", await fetchFile(musicUrl));
    const mi = nextInput++; inputs.push("-stream_loop", "-1", "-i", "music.mp3");
    // The music drops out for a beat just before the big moment, then comes back with the hit.
    const drop = revealT != null && revealT > 0.6 ? `,volume='if(between(t,${(revealT - 0.45).toFixed(3)},${revealT.toFixed(3)}),0.06,1)':eval=frame` : "";
    g.push(`[${mi}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${r.music.volume}${drop}[mu]`);
    if (a && r.music.duck) {
      g.push(`[${a}]asplit[vx][sc]`, `[mu][sc]sidechaincompress=threshold=0.03:ratio=8:attack=15:release=400[duck]`, `[vx][duck]amix=inputs=2:duration=first:normalize=0[mix]`);
      a = "mix";
    } else if (a) { g.push(`[${a}][mu]amix=inputs=2:duration=first:normalize=0[mix]`); a = "mix"; }
    else a = "mu";
  }

  // ----- timing of the "editor touches", in seconds of the finished video -----
  const joins = [];
  if (cold) joins.push(coldDur / sp);
  for (const s of bigCuts) { const t = outAt(s); if (t != null) joins.push(t); }
  const clipJoins = video && facts.hasVideo ? (facts.clipStarts || []).slice(1).map(picAt).filter(t => t != null && t > 0.5 && t < total - 0.5) : [];
  joins.push(...clipJoins);
  const brollPlaced = video && facts.hasVideo ? broll.map(b => ({ ...b, t: picAt(b.at) })).filter(b => b.t != null && b.t < total - 0.5) : [];
  for (const b of brollPlaced) joins.push(b.t);
  const sentenceStarts = words.filter((w, i) => i && /[.!?]$/.test(words[i - 1].w)).map(w => w.s);
  const partJoins = []; { let acc = coldDur; for (const [x, y] of parts) { if (acc > 0) partJoins.push(acc / sp); acc += y - x; } }
  if (revealT != null) joins.push(revealT);
  // Cuts land on the beat of the built-in music, like an editor cutting to the track.
  const bpm = r.music && musicUrl ? BUILTIN_MUSIC[r.music.file]?.bpm : null;
  const snap = t => { if (!bpm) return t; const b = 60 / bpm, n = Math.round(t / b) * b; return Math.abs(n - t) <= 0.22 ? n : t; };
  let camCuts = cameraCuts([...joins, ...sentenceStarts, ...(r.voiceover ? [] : partJoins)], total);
  // Pattern interrupts: never more than about 4 seconds without something changing on screen.
  { const e = [0, ...camCuts, total], add = [];
    for (let i = 0; i + 1 < e.length; i++) { const gap = e[i + 1] - e[i]; if (gap > 4.2) { const n = Math.ceil(gap / 3.2) - 1; for (let j = 1; j <= n; j++) add.push(e[i] + (gap * j) / (n + 1)); } }
    camCuts = [...new Set([...camCuts, ...add].map(snap).map(t => +t.toFixed(3)))].sort((x, y) => x - y).filter((t, i, l) => t > 0.5 && total - t > 0.5 && (!i || t - l[i - 1] >= 0.8)); }
  let transitions = [];
  if (r.transition !== "none") {
    // Like a human editor: at real section changes, a few seconds apart, never more than 4.
    const spread = list => { const out = []; for (const t of [...list].sort((x, y) => x - y)) if (t >= 1.5 && total - t >= 1.5 && (!out.length || t - out[out.length - 1] >= 4)) out.push(t); return out; };
    transitions = spread(joins);
    if (transitions.length < 2) transitions = spread([...transitions, ...sentenceStarts.filter(t => !transitions.some(x => Math.abs(x - t) < 4))]);
    transitions = transitions.slice(0, 4).map(snap);
  }
  const keyTimes = words.filter(w => r.emphasis.some(e => norm(e) === norm(w.w))).map(w => w.s).slice(0, 8);
  const stickers = video && facts.hasVideo ? r.stickers.map(x => ({ ...x, t: picAt(x.at) })).filter(x => x.t != null && x.t < total - 0.4) : [];
  const circles = video && facts.hasVideo ? r.circles.map(x => ({ ...x, t: picAt(x.at) })).filter(x => x.t != null && x.t < total - 0.4) : [];

  // ----- picture -----
  let v = null, W = 0, H = 0, brandUsed = false;
  if (video) {
    [W, H] = frameSize(facts, r);
    if (facts.hasVideo) {
      const useFace = r.aspect !== "original" && r.fit === "crop" && facts.faces?.length && facts.w > facts.h * 1.05;
      const cw = r.aspect === "1:1" ? "ih" : "ih*9/16";
      const prep = (input, label, offset) => {
        let c = `[${input}:v]fps=30,format=yuv420p`;
        if (r.hideOldText !== "none") {
          const [y, h] = BANDS[r.hideOldText];
          // Joined clips: blur only during the clips that have old captions (source time; a cold open's input starts at its offset).
          const tc = facts.clipStarts?.length > 1 && Array.isArray(facts.seen?.textClips) ? facts.seen.textClips : null;
          const en = tc ? `:enable='${tc.map(i => `between(t+${offset},${facts.clipStarts[i] ?? 0},${(facts.clipStarts[i + 1] ?? 1e6)})`).join("+") || 0}'` : "";
          c += `,split[${label}o0][${label}o1];[${label}o1]crop=iw:ih*${h}:0:ih*${y},boxblur=22:4[${label}ob];[${label}o0][${label}ob]overlay=0:H*${y}${en}`;
        }
        if (useFace) c += `,crop=w='trunc(${cw}/2)*2':h=ih:x='${faceCropX(facts.faces, `(${cw})`, offset)}':y=0`;
        return c;
      };
      const warpExpr = spans.map(([x, y, q]) => `+(${(1 / q - 1).toFixed(4)})*clip(N/30-${x.toFixed(3)},0,${(y - x).toFixed(3)})`).join("");
      g.push(`${prep(0, "m", 0)},select='${sel}',setpts=N/30/TB${spans.length ? `,setpts='(N/30${warpExpr})/TB',fps=30` : ""}[vm]`);
      if (cold) { g.push(`${prep(coldIn, "c", cold[0])},setpts=PTS-STARTPTS[vc]`, `[vc][vm]concat=n=2:v=1:a=0[vcat]`); v = "vcat"; } else v = "vm";
      let chain = `[${v}]null`;
      if (sp !== 1) chain += `,setpts=PTS/${sp},fps=30`;
      if (total > vidTotal + 0.05) {
        // The new voice is longer than the picture: slow the picture a little (to 0.7x at most), then hold the last frame.
        if (slow < 0.99) chain += `,setpts=PTS/${slow.toFixed(4)},fps=30`;
        const left = total - vidTotal / slow;
        if (left > 0.05) chain += `,tpad=stop_mode=clone:stop_duration=${(left + 0.5).toFixed(2)}`;
      }
      g.push(chain + "[v0]"); v = "v0";
      if (r.aspect !== "original" && r.fit === "blur") {
        g.push(`[${v}]split[bg][fg]`, `[bg]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=20:2[bgb]`,
          `[fg]scale=${W}:${H}:force_original_aspect_ratio=decrease[fgs]`, `[bgb][fgs]overlay=(W-w)/2:(H-h)/2,setsar=1[fr]`);
      } else if (r.aspect !== "original") {
        g.push(`[${v}]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1[fr]`);
      } else g.push(`[${v}]scale=${W}:${H},setsar=1[fr]`);
      v = "fr";
      // B-roll: stock clips laid over the picture while the voice keeps going.
      for (const [i, b] of brollPlaced.entries()) {
        const name = `broll${i}.mp4`;
        await engine.writeFile(name, await fetchFile(b.url));
        const bi = nextInput++; inputs.push("-i", name);
        g.push(`[${bi}:v]fps=30,scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,format=yuv420p,trim=duration=${b.seconds.toFixed(2)},setpts=PTS-STARTPTS+${b.t.toFixed(3)}/TB[br${i}]`,
          `[${v}][br${i}]overlay=eof_action=pass:enable='between(t,${b.t.toFixed(3)},${(b.t + b.seconds).toFixed(3)})'[vb${i}]`);
        v = `vb${i}`;
      }
      if (r.look !== "none" && LOOK_FILTERS[r.look]) { g.push(`[${v}]${LOOK_FILTERS[r.look]}[lk]`); v = "lk"; }
      // Where the important thing is (from the AI's shot notes), as a fraction of the finished frame.
      const toFrame = (fx, fy) => {
        if (r.aspect !== "original" && r.fit === "blur") return null;
        const k = Math.max(W / facts.w, H / facts.h), ox = (facts.w * k - W) / 2, oy = (facts.h * k - H) / 2;
        const cl = q => Math.min(0.95, Math.max(0.05, q));
        return { x: useFace ? 0.5 : cl((fx * facts.w * k - ox) / W), y: cl((fy * facts.h * k - oy) / H) };
      };
      const srcAtOut = t => {
        const pic = t * slow * sp;
        if (cold && pic < coldDur) return cold[0] + pic;
        return unmapTime(parts, unwarp(spans, pic - coldDur));
      };
      const focusAt = t => {
        const s = srcAtOut(t), m = (facts.watch?.moments || []).find(o => s >= o.start && s < o.end);
        return m ? toFrame(m.focus.x, m.focus.y) : null;
      };
      // Circles: drawn on the picture before the camera moves, so they stay on the thing they point at.
      if (circles.length) {
        await engine.writeFile("circle.png", await circlePng());
        for (const [i, c] of circles.entries()) {
          const f = toFrame(c.x, c.y) || { x: 0.5, y: 0.5 }, D = even(W * 0.34);
          const ci = nextInput++; inputs.push("-framerate", "30", "-loop", "1", "-t", c.seconds.toFixed(2), "-i", "circle.png");
          g.push(`[${ci}:v]format=rgba,scale=${D}:${Math.round(D * 0.86)},fade=t=in:st=0:d=0.15:alpha=1,fade=t=out:st=${(c.seconds - 0.2).toFixed(2)}:d=0.2:alpha=1,setpts=PTS-STARTPTS+${c.t.toFixed(3)}/TB[ci${i}]`,
            `[${v}][ci${i}]overlay=x=${Math.round(f.x * W - D / 2)}:y=${Math.round(f.y * H - D * 0.43)}:eof_action=pass[vc${i}]`);
          v = `vc${i}`;
        }
      }
      // Camera: punch-ins, slow push-ins, zoom transitions and shakes, as one zoom expression.
      const zTerms = [], sTerms = [];
      const F = t => Math.round(t * 30);
      if (r.zoom !== "none") {
        const edges = [0, ...camCuts, total];
        for (let i = 0; i + 1 < edges.length; i++) {
          const f0 = F(edges[i]), f1 = F(edges[i + 1]) - 1;
          if (f1 <= f0) continue;
          const odd = i % 2 === 1;
          if (r.zoom === "punch" && odd) zTerms.push(`0.14*between(on,${f0},${f1})`);
          else if (r.zoom === "smooth") zTerms.push(`0.09*(on-${f0})/${f1 - f0}*between(on,${f0},${f1})`);
          else if (r.zoom === "mixed") zTerms.push(odd ? `0.13*between(on,${f0},${f1})` : `0.07*(on-${f0})/${f1 - f0}*between(on,${f0},${f1})`);
        }
      }
      if (r.transition === "zoom") for (const t of transitions) zTerms.push(`0.25*max(0,1-(on-${F(t)})/9)*between(on,${F(t)},${F(t) + 9})`);
      if (r.shake) for (const t of keyTimes) { const f = F(t); sTerms.push(`between(on,${f},${f + 9})`); zTerms.push(`0.06*between(on,${f},${f + 9})`); }
      if (revealT != null) { const f = F(revealT); zTerms.push(`0.2*max(0,1-(on-${f})/14)*between(on,${f},${f + 14})`); sTerms.push(`between(on,${f},${f + 8})`); }
      if (zTerms.length) {
        const S = sTerms.length ? `(${sTerms.join("+")})` : "0";
        // Each shot zooms towards what matters in it (the AI's focus point), not just the middle.
        const edges = [0, ...camCuts, total], fx = [], fy = [];
        for (let i = 0; i + 1 < edges.length; i++) { const f = facts.watch ? focusAt((edges[i] + edges[i + 1]) / 2) : null; fx.push([F(edges[i + 1]), f ? f.x : 0.5]); fy.push([F(edges[i + 1]), f ? f.y : 0.45]); }
        const pw = l => l.slice(0, -1).reduceRight((e, [f, q]) => `if(lt(on,${f}),${q.toFixed(3)},${e})`, l[l.length - 1][1].toFixed(3));
        const X = `max(0,min(iw-iw/zoom,${pw(fx)}*iw-iw/zoom/2+${S}*(iw-iw/zoom)*0.35*sin(on*2.7)))`;
        const Y = `max(0,min(ih-ih/zoom,${pw(fy)}*ih-ih/zoom/2+${S}*(ih-ih/zoom)*0.3*cos(on*3.1)))`;
        g.push(`[${v}]zoompan=z='1+${zTerms.join("+")}':x='${X}':y='${Y}':d=1:s=${W}x${H}:fps=30,setsar=1[zm]`);
        v = "zm";
      }
      if (revealT != null && r.transition !== "flash") {
        g.push(`[${v}]drawbox=x=0:y=0:w=iw:h=ih:color=white@0.7:t=fill:enable='between(t,${revealT.toFixed(3)},${(revealT + 0.06).toFixed(3)})'[rv]`);
        v = "rv";
      }
      // Pop-up emoji: on top of the moving picture, bouncing in.
      for (const [i, st] of stickers.entries()) {
        try {
          await engine.writeFile(`stk${i}.png`, await emojiPng(st.emoji));
          const D = even(W * 0.27), x0 = i % 2 ? Math.round(W * 0.06) : Math.round(W * 0.7 - D / 2), y0 = Math.round(H * 0.27);
          const si = nextInput++; inputs.push("-framerate", "30", "-loop", "1", "-t", st.seconds.toFixed(2), "-i", `stk${i}.png`);
          g.push(`[${si}:v]format=rgba,scale=${D}:${D},fade=t=in:st=0:d=0.1:alpha=1,fade=t=out:st=${(st.seconds - 0.2).toFixed(2)}:d=0.2:alpha=1,setpts=PTS-STARTPTS+${st.t.toFixed(3)}/TB[sk${i}]`,
            `[${v}][sk${i}]overlay=x=${x0}:y='${y0}+${Math.round(H * 0.05)}*exp(-(t-${st.t.toFixed(3)})*8)*cos((t-${st.t.toFixed(3)})*20)':eof_action=pass[vs${i}]`);
          v = `vs${i}`; st.ok = true;
        } catch (e) { console.warn("sticker skipped", st.emoji, e); }
      }
      if (r.transition === "flash") for (const [i, t] of transitions.entries()) {
        g.push(`[${v}]drawbox=x=0:y=0:w=iw:h=ih:color=white@0.85:t=fill:enable='between(t,${(t - 0.02).toFixed(3)},${(t + 0.05).toFixed(3)})',drawbox=x=0:y=0:w=iw:h=ih:color=white@0.35:t=fill:enable='between(t,${(t + 0.05).toFixed(3)},${(t + 0.12).toFixed(3)})'[fl${i}]`);
        v = `fl${i}`;
      }
      if (r.transition === "whip" && transitions.length) {
        g.push(`[${v}]avgblur=sizeX=32:sizeY=1:enable='${transitions.map(t => `between(t,${(t - 0.07).toFixed(3)},${(t + 0.07).toFixed(3)})`).join("+")}'[wh]`);
        v = "wh";
      }
    } else {
      // Audio only: a coloured background with a moving sound wave.
      const bgc = (COLORS[r.background] || COLORS.navy).replace("#", "0x");
      g.push(`color=c=${bgc}:s=${W}x${H}:r=30:d=${total.toFixed(3)}[bgc]`);
      if (a) {
        g.push(`[${a}]asplit[aout][aw]`, `[aw]showwaves=s=${W}x${Math.round(H * 0.16)}:mode=cline:rate=30:colors=white[wv]`,
          `[bgc][wv]overlay=0:${Math.round(H * 0.4)}:shortest=1,format=yuv420p[wvv]`);
        a = "aout"; v = "wvv";
      } else v = "bgc";
    }
    if (r.endCard) { g.push(`[${v}]drawbox=x=0:y=0:w=iw:h=ih:color=black@0.45:t=fill:enable='gte(t,${Math.max(0, total - endHold).toFixed(3)})'[ec]`); v = "ec"; }
    // The creator's logo: small in the top corner, then big above the end card text.
    if (useBrand?.logoUrl) {
      try {
        const lg = await logoPng(useBrand.logoUrl);
        await engine.writeFile("logo.png", lg.data);
        const endT = r.endCard ? Math.max(0, total - endHold) : total;
        const sw = even(Math.min(W, H) * 0.16), sh = even(sw * lg.h / lg.w), m = Math.round(Math.min(W, H) * 0.045);
        const bw = even(Math.min(W, H) * 0.34), bh = even(bw * lg.h / lg.w);
        const li = nextInput++; inputs.push("-framerate", "30", "-loop", "1", "-t", total.toFixed(3), "-i", "logo.png");
        g.push(`[${li}:v]format=rgba,split[lg0][lg1]`, `[lg0]scale=${sw}:${sh},colorchannelmixer=aa=0.9[lgs]`,
          `[${v}][lgs]overlay=x=W-w-${m}:y=${m + (r.progressBar ? Math.max(6, Math.round(H * 0.008)) : 0)}:enable='lt(t,${endT.toFixed(3)})'[lgv]`);
        v = "lgv";
        if (r.endCard) {
          g.push(`[lg1]scale=${bw}:${bh},fade=t=in:st=${endT.toFixed(3)}:d=0.3:alpha=1[lgb]`,
            `[${v}][lgb]overlay=x=(W-w)/2:y=${Math.round(H / 2 - bh - H * 0.06)}:enable='gte(t,${endT.toFixed(3)})'[lge]`);
          v = "lge";
        } else g.push(`[lg1]nullsink`);
        brandUsed = true;
      } catch (e) { console.warn("logo skipped", e); }
    }
    if (r.progressBar) {
      const barH = Math.max(6, Math.round(H * 0.008));
      g.push(`color=c=${capHex.replace("#", "0x")}:s=${W}x${barH}:r=30:d=${total.toFixed(3)}[bar]`,
        `[${v}][bar]overlay=x='-w+W*t/${total.toFixed(3)}':y=0:eof_action=pass[pbv]`);
      v = "pbv";
    }
    if ((r.captions.on && words.length) || r.hook || r.endCard) {
      await engine.writeFile("subs.ass", new TextEncoder().encode(buildAss(W, H, { ...r, endHold }, words, total, capHex)));
      g.push(`[${v}]ass=subs.ass:fontsdir=/fonts[sub]`); v = "sub";
    }
  }

  // ----- sound effects, on top of everything (never ducked) -----
  let sfxCount = 0;
  if (video && r.sfx) {
    const ev = { whoosh: [], pop: [], hit: [] };
    const spaced = (list, gap, max) => { const out = []; for (const t of [...list].sort((x, y) => x - y)) if (t >= 0 && t < total - 0.2 && (!out.length || t - out[out.length - 1] >= gap)) out.push(t); return out.slice(0, max); };
    const camTimes = r.zoom === "none" ? [] : camCuts.filter((_, i) => r.zoom !== "smooth" && i % 2 === 0);
    // Like a good editor: sound effects that support the edit, not on every single cut.
    const wt = spaced(transitions.map(t => t - 0.18), 1, 4);
    ev.whoosh = [...wt, ...spaced(camTimes.map(t => t - 0.18).filter(t => wt.every(x => Math.abs(x - t) >= 2.2)), 2.2, 7 - wt.length)].sort((x, y) => x - y);
    ev.pop = spaced([...stickers.filter(x => x.ok).map(x => x.t), ...circles.map(x => x.t), ...keyTimes], 1.5, 5);
    ev.hit = spaced([...(r.hook || cold ? [0.02] : []), ...(cold ? [coldDur / sp] : []), ...(revealT != null ? [revealT] : []), ...(r.endCard ? [Math.max(0, total - endHold)] : [])], 1, 4);
    ev.riser = revealT != null && revealT > 1 ? [Math.max(0, revealT - 1.6)] : [];
    const used = Object.entries(ev).filter(([, l]) => l.length);
    if (used.length) {
      await loadSfx();
      const vol = { whoosh: 0.5, pop: 0.55, hit: 0.8, riser: 0.4 };
      const pieces = [];
      for (const [name, list] of used) {
        const si = nextInput++; inputs.push("-i", `sfx_${name}.mp3`);
        g.push(`[${si}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${vol[name]},asplit=${list.length}${list.map((_, j) => `[s${name}${j}]`).join("")}`);
        list.forEach((t, j) => { const ms = Math.max(0, Math.round(t * 1000)); g.push(`[s${name}${j}]adelay=${ms}|${ms}[d${name}${j}]`); pieces.push(`[d${name}${j}]`); });
      }
      sfxCount = pieces.length;
      g.push(`${pieces.join("")}amix=inputs=${pieces.length}:duration=longest:normalize=0[sfx]`);
      if (a) { g.push(`[${a}][sfx]amix=inputs=2:duration=first:normalize=0[asfx]`); a = "asfx"; }
      else { g.push(`[sfx]apad[asfx]`); a = "asfx"; }
    }
  }

  onStep(audioOut ? "Cleaning up your audio" : "Editing your video", 0);
  const prog = ({ time }) => { const s = time / 1e6; if (s > 0) onStep(audioOut ? "Cleaning up your audio" : "Editing your video", Math.min(0.99, s / total)); };
  engine.on("progress", prog);
  const out = audioOut ? "out.mp3" : "out.mp4";
  const args = ["-hide_banner", ...inputs, "-filter_complex", g.join(";")];
  if (v) args.push("-map", `[${v}]`);
  if (a) args.push("-map", `[${a}]`);
  if (audioOut) args.push("-t", total.toFixed(3), "-c:a", "libmp3lame", "-b:a", "160k", out);
  else {
    if (a) args.push("-c:a", "aac", "-b:a", "128k", "-ar", "48000");
    args.push("-t", total.toFixed(3), "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-pix_fmt", "yuv420p", "-r", "30", "-movflags", "+faststart", out);
  }
  if (!a && audioOut) throw new Error("There is no sound left to save.");
  if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") window.__hooksmithLastEdit = { args, graph: g };
  let code;
  try { code = await engine.exec(args); }
  finally { engine.off("progress", prog); }
  const tail = logs.slice(-15).join("\n");
  for (const f of ["subs.ass", "music.mp3", "voice.wav", "circle.png", "logo.png", ...brollPlaced.map((_, i) => `broll${i}.mp4`), ...stickers.map((_, i) => `stk${i}.png`)]) await engine.deleteFile(f).catch(() => {});
  if (code !== 0) { console.error("ffmpeg failed", code, tail, g.join(";\n")); throw new Error("The edit failed while rendering. Try a simpler edit or a shorter clip."); }
  const data = await engine.readFile(out);
  await engine.deleteFile(out).catch(() => {});
  onStep("Done", 1);

  const report = [];
  const s1 = x => `${Math.round(x * 10) / 10} s`;
  report.push(`Length: ${s1(facts.duration)} → ${s1(total)}`);
  if (removed.pause > 0.05) report.push(`Cut ${s1(removed.pause)} of pauses`);
  else if (r.removePauses) report.push("Found no pauses worth cutting");
  if (r.cutFillers) report.push(fillers ? `Cut ${fillers} filler or repeated word${fillers > 1 ? "s" : ""}` : "Found no filler words to cut");
  if (removed.cut > 0.05) report.push(`Removed ${s1(removed.cut)} you did not need (${r.cuts.length} part${r.cuts.length > 1 ? "s" : ""})`);
  if (cold) report.push(`Opens with your strongest moment (${s1(coldDur)} teaser)`);
  if (video && facts.hasVideo && (W !== facts.w || H !== facts.h)) report.push(`Frame: ${facts.w}×${facts.h} → ${W}×${H}${facts.faces?.length && r.aspect !== "original" && r.fit === "crop" && facts.w > facts.h ? ", following the face" : ""}`);
  if (video && facts.hasVideo && r.zoom !== "none") report.push(`Camera moves: ${camCuts.length + 1} shots${r.shake && keyTimes.length ? `, ${keyTimes.length} shakes` : ""}`);
  if (video && facts.hasVideo && transitions.length) report.push(`${transitions.length} ${r.transition} transition${transitions.length > 1 ? "s" : ""}`);
  if (spans.length) report.push(spans.map(([x, y, q]) => (q > 1 ? `Sped through ${s1(y - x)} at ${q}x` : `Slow motion on ${s1(y - x)} at ${q}x`)).join(", "));
  if (revealT != null) report.push(`Built up to the big moment at ${s1(revealT)}: riser, music drop, hit and zoom`);
  if (facts.watch?.moments?.length && r.zoom !== "none" && video && facts.hasVideo) report.push("Zooms aim at what matters in each shot (the AI watched the video)");
  if (bpm && video && facts.hasVideo && (camCuts.length || transitions.length)) report.push("Cuts and zooms land on the music's beat");
  if (stickers.some(x => x.ok)) report.push(`Pop-up emoji: ${stickers.filter(x => x.ok).map(x => x.emoji).join(" ")}`);
  if (circles.length) report.push(`Circled the important thing ${circles.length > 1 ? `${circles.length} times` : "once"}`);
  if (brollPlaced.length) report.push(`${brollPlaced.length} stock clip${brollPlaced.length > 1 ? "s" : ""} (free stock footage)`);
  if (video && facts.hasVideo && r.look !== "none") report.push(`Colour look: ${r.look}`);
  if (r.voiceover) report.push("New AI voiceover");
  if (video && r.captions.on) report.push(words.length ? `Captions: ${words.length} words${keyTimes.length ? `, ${keyTimes.length} key words highlighted` : ""}` : "Captions skipped: no speech found");
  if (sfxCount) report.push(`${sfxCount} sound effects`);
  if (r.voiceEnhance && !r.voiceover && facts.hasAudio && r.keepVoice) report.push("Studio voice: less noise, clearer and warmer");
  if (r.music && musicUrl) report.push(BUILTIN_MUSIC[r.music.file] ? `Music: ${BUILTIN_MUSIC[r.music.file].name.replace(" (built-in)", "")} (made for Hooksmith, free to use)` : "Music added");
  if (video && r.endCard) report.push("End card added");
  if (brandUsed) report.push(`Your logo in the corner${r.endCard ? " and on the end card" : ""}`);
  if (video && r.captions.on && r.captions.color === "brand" && useBrand?.color) report.push("Captions in your brand colour");
  if (scriptNote) report.push(scriptNote === "hindi" ? "Captions written in Hindi letters" : "Captions written in Hinglish (English letters)");
  if (clipJoins.length) report.push(`${clipJoins.length + 1} clips joined into one video`);
  return {
    blob: new Blob([data.buffer], { type: audioOut ? "audio/mpeg" : "video/mp4" }),
    duration: total, size: [W, H], report, kind: audioOut ? "audio" : "video",
  };
}

// Exposed for debugging and tests.
export const _internals = { logs: () => logs.slice(-40), probe, silences, keepParts, removals, remap, buildAss, chunk, cameraCuts, faceCropX, loadCore, rampSpans, warp, unwarp, unmapTime };
