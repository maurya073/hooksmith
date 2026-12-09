"use client";
// Free, in-browser video editor: runs FFmpeg (ffmpeg.wasm) on the user's own computer,
// so no paid render server is needed. Only the steps in lib/recipe.js are possible.
import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";
import { COLORS } from "./recipe";

const CORE = "0.12.10";
const FONTS = ["Anton-Regular.ttf", "Poppins-SemiBold.ttf"];
let engine = null, loading = null, logs = [];

// Single-core ffmpeg.wasm: no special browser settings needed, works in every modern browser,
// and edits a 30 to 60 second clip in well under a minute on a laptop.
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

async function run(args) { logs = []; await engine.exec(args); return logs.join("\n"); }

// ---------- reading the clip ----------
function probe(log) {
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(log);
  const duration = d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0;
  const v = /Stream #[^\n]*Video:[^\n]*?, (\d{2,5})x(\d{2,5})/.exec(log);
  let w = v ? +v[1] : 1280, h = v ? +v[2] : 720;
  const rot = /rotation of (-?[\d.]+) degrees/.exec(log) || /rotate\s*:\s*(-?\d+)/.exec(log);
  if (rot && Math.abs(Math.round(+rot[1])) % 180 === 90) [w, h] = [h, w];
  return { duration, w, h, hasVideo: !!v, hasAudio: /Stream #[^\n]*Audio:/.test(log) };
}

function silences(log) {
  const out = []; let s = null;
  for (const line of log.split("\n")) {
    const a = /silence_start: (-?[\d.]+)/.exec(line); if (a) s = Math.max(0, +a[1]);
    const b = /silence_end: ([\d.]+)/.exec(line); if (b && s != null) { out.push([s, +b[1]]); s = null; }
  }
  if (s != null) out.push([s, Infinity]);
  return out;
}

// Parts of the source to keep, in source seconds.
function keepParts(info, r, quiet) {
  const t0 = Math.min(r.trim.start, Math.max(0, info.duration - 0.5));
  const t1 = r.trim.end != null ? Math.min(r.trim.end, info.duration) : info.duration;
  let parts = [[t0, t1]];
  if (r.removePauses && quiet.length) {
    const pad = 0.12; parts = []; let cur = t0;
    for (const [a, b] of quiet) {
      const ca = Math.max(a + pad, t0), cb = Math.min(b - pad, t1);
      if (cb - ca < 0.25) continue;
      if (ca - cur > 0.15) parts.push([cur, ca]);
      cur = cb;
    }
    if (t1 - cur > 0.15) parts.push([cur, t1]);
    if (!parts.length) parts = [[t0, t1]];
  }
  if (r.maxLength) {
    let left = r.maxLength * r.speed; const cut = [];
    for (const [a, b] of parts) { if (left <= 0.05) break; const e = Math.min(b, a + left); cut.push([a, e]); left -= e - a; }
    parts = cut;
  }
  return parts;
}

function remap(words, parts, speed) {
  const out = []; let acc = 0; const starts = parts.map(([a, b]) => { const s = acc; acc += b - a; return s; });
  for (const w of words) {
    const mid = (w.s + w.e) / 2;
    const i = parts.findIndex(([a, b]) => mid >= a && mid <= b);
    if (i < 0) continue;
    const [a, b] = parts[i];
    out.push({ w: w.w, s: (starts[i] + Math.max(0, w.s - a)) / speed, e: (starts[i] + Math.min(b - a, w.e - a)) / speed });
  }
  return out;
}

// ---------- captions and hook text (an .ass subtitle file) ----------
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

function buildAss(W, H, r, words, total) {
  let u = Math.min(W / 720, H / 1280); if (W > H) u *= 1.35;
  const cu = u * ({ small: 0.78, medium: 1, large: 1.3 }[r.captions.size] || 1);
  const c = assColor(COLORS[r.captions.color] || COLORS.yellow), white = assColor("#FFFFFF"), black = assColor("#000000");
  const mv = Math.round(H * (r.captions.position === "middle" ? 0 : 0.16));
  const al = r.captions.position === "middle" ? 5 : 2, ml = Math.round(W * 0.08);
  const st = {
    clean: `Style: Cap,Poppins SemiBold,${Math.round(44 * cu)},${white},${white},${black},&H80000000,0,0,0,0,100,100,0,0,1,${(3 * u).toFixed(1)},${(1.5 * u).toFixed(1)},${al},${ml},${ml},${mv},1`,
    bold: `Style: Cap,Anton,${Math.round(80 * cu)},${white},${white},${black},&H80000000,0,0,0,0,100,100,1,0,1,${(5 * u).toFixed(1)},${(2 * u).toFixed(1)},${al},${ml},${ml},${mv},1`,
    pop: `Style: Cap,Anton,${Math.round(104 * cu)},${c},${c},${black},&H80000000,0,0,0,0,100,100,1,0,1,${(6 * u).toFixed(1)},${(2.5 * u).toFixed(1)},${al},${ml},${ml},${mv},1`,
  }[r.captions.style];
  const hookAl = r.hook?.position === "middle" ? 5 : 8;
  const hook = `Style: Hook,Anton,${Math.round(84 * u)},${black},${black},${c},${c},0,0,0,0,100,100,1,0,3,${(14 * u).toFixed(1)},0,${hookAl},${ml},${ml},${Math.round(H * 0.11)},1`;
  const ev = [];
  if (r.captions.on && words.length) {
    if (r.captions.style === "clean") {
      const ch = chunk(words, 6, 30);
      ch.forEach((g, i) => { const end = Math.min(ch[i + 1] ? ch[i + 1][0].s : total, g[g.length - 1].e + 0.4); ev.push(`Dialogue: 1,${ts(g[0].s)},${ts(end)},Cap,,0,0,0,,${g.map(x => clean(x.w)).join(" ")}`); });
    } else if (r.captions.style === "bold") {
      const ch = chunk(words, 3, 18);
      ch.forEach((g, i) => {
        const gEnd = Math.min(ch[i + 1] ? ch[i + 1][0].s : total, g[g.length - 1].e + 0.4);
        g.forEach((w, j) => {
          const s = j === 0 ? g[0].s : w.s, e = g[j + 1] ? g[j + 1].s : gEnd;
          if (e <= s) return;
          const line = g.map((x, k) => (k === j ? `{\\c${c}}` : `{\\c${white}}`) + clean(x.w).toUpperCase()).join(" ");
          ev.push(`Dialogue: 1,${ts(s)},${ts(e)},Cap,,0,0,0,,${line}`);
        });
      });
    } else {
      words.forEach((w, i) => {
        const e = Math.min(words[i + 1] ? words[i + 1].s : total, w.e + 0.5);
        if (e <= w.s) return;
        ev.push(`Dialogue: 1,${ts(w.s)},${ts(e)},Cap,,0,0,0,,{\\fscx70\\fscy70\\t(0,90,\\fscx100\\fscy100)}${clean(w.w).toUpperCase()}`);
      });
    }
  }
  if (r.hook) ev.push(`Dialogue: 2,${ts(0)},${ts(Math.min(r.hook.seconds, total))},Hook,,0,0,0,,{\\fad(150,250)}${clean(r.hook.text)}`);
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

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${ev.join("\n")}
`;
}

// ---------- the edit ----------
const even = n => Math.max(2, Math.round(n / 2) * 2);
function frameSize(info, r) {
  if (r.aspect === "9:16") return [720, 1280];
  if (r.aspect === "1:1") return [720, 720];
  const s = Math.min(1, 1280 / Math.max(info.w, info.h));
  return [even(info.w * s), even(info.h * s)];
}

/**
 * srcUrl: the clip to edit. recipe: from lib/recipe.js. musicUrl: URL of the chosen MP3 or null.
 * transcribe(blob) -> [{w,s,e}] : called only when captions are on.
 * onStep(text, fraction) reports progress. Returns { blob, duration, words }.
 */
export async function renderEdit({ srcUrl, recipe: r, musicUrl, transcribe, words: cachedWords, onStep = () => {} }) {
  onStep("Loading the video editor (first time takes a moment)", 0);
  await loadEngine();
  onStep("Reading your clip", 0);
  await engine.writeFile("in.mp4", await fetchFile(srcUrl));
  const info = probe(await run(["-hide_banner", "-i", "in.mp4"]));
  if (!info.hasVideo) throw new Error("This file has no video track.");
  if (!info.duration) throw new Error("Could not read the clip's length.");

  let quiet = [];
  if (r.removePauses && info.hasAudio) {
    onStep("Finding the pauses", 0);
    quiet = silences(await run(["-hide_banner", "-i", "in.mp4", "-vn", "-af", "silencedetect=noise=-32dB:d=0.45", "-f", "null", "-"]));
  }
  const parts = keepParts(info, r, quiet);
  const total = parts.reduce((n, [a, b]) => n + (b - a), 0) / r.speed;

  let words = [];
  if (r.captions.on && info.hasAudio) {
    let raw = cachedWords;
    if (!raw) {
      onStep("Writing the captions", 0);
      await run(["-hide_banner", "-i", "in.mp4", "-vn", "-ac", "1", "-ar", "16000", "-b:a", "40k", "-t", "480", "voice.mp3"]);
      const a = await engine.readFile("voice.mp3");
      await engine.deleteFile("voice.mp3");
      raw = await transcribe(new Blob([a.buffer], { type: "audio/mpeg" }));
    }
    cachedWords = raw;
    words = remap(raw || [], parts, r.speed);
  }

  const [W, H] = frameSize(info, r);
  const g = [];
  const k = parts.length;
  g.push(`[0:v]fps=30,format=yuv420p${k > 1 ? `,split=${k}${parts.map((_, i) => `[sv${i}]`).join("")}` : "[sv0]"}`);
  parts.forEach(([a, b], i) => g.push(`[sv${i}]trim=start=${a.toFixed(3)}:end=${b.toFixed(3)},setpts=PTS-STARTPTS[tv${i}]`));
  if (info.hasAudio) {
    g.push(`[0:a]aresample=48000,aformat=channel_layouts=stereo${k > 1 ? `,asplit=${k}${parts.map((_, i) => `[sa${i}]`).join("")}` : "[sa0]"}`);
    parts.forEach(([a, b], i) => g.push(`[sa${i}]atrim=start=${a.toFixed(3)}:end=${b.toFixed(3)},asetpts=PTS-STARTPTS[ta${i}]`));
    g.push(`${parts.map((_, i) => `[tv${i}][ta${i}]`).join("")}concat=n=${k}:v=1:a=1[cv][ca]`);
  } else {
    g.push(`${parts.map((_, i) => `[tv${i}]`).join("")}concat=n=${k}:v=1:a=0[cv]`);
  }
  let v = "cv", a = info.hasAudio ? "ca" : null;
  if (r.speed !== 1) {
    g.push(`[${v}]setpts=PTS/${r.speed}[spv]`); v = "spv";
    if (a) { g.push(`[${a}]atempo=${r.speed}[spa]`); a = "spa"; }
  }
  if (r.aspect !== "original" && r.fit === "blur") {
    g.push(`[${v}]split[bg][fg]`, `[bg]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=20:2[bgb]`,
      `[fg]scale=${W}:${H}:force_original_aspect_ratio=decrease[fgs]`, `[bgb][fgs]overlay=(W-w)/2:(H-h)/2,setsar=1[fr]`);
  } else if (r.aspect !== "original") {
    g.push(`[${v}]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1[fr]`);
  } else {
    g.push(`[${v}]scale=${W}:${H},setsar=1[fr]`);
  }
  v = "fr";
  if ((r.captions.on && words.length) || r.hook) {
    await engine.writeFile("subs.ass", new TextEncoder().encode(buildAss(W, H, r, words, total)));
    g.push(`[${v}]ass=subs.ass:fontsdir=/fonts[sub]`); v = "sub";
  }
  const inputs = ["-i", "in.mp4"];
  if (a && r.loudness) { g.push(`[${a}]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[ln]`); a = "ln"; }
  if (r.music && musicUrl) {
    onStep("Adding your music", 0);
    await engine.writeFile("music.mp3", await fetchFile(musicUrl));
    inputs.push("-stream_loop", "-1", "-i", "music.mp3");
    g.push(`[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=${r.music.volume}[mu]`);
    if (a && r.music.duck) {
      g.push(`[${a}]asplit[vo][sc]`, `[mu][sc]sidechaincompress=threshold=0.03:ratio=8:attack=15:release=400[duck]`, `[vo][duck]amix=inputs=2:duration=first:normalize=0[mix]`);
      a = "mix";
    } else if (a) {
      g.push(`[${a}][mu]amix=inputs=2:duration=first:normalize=0[mix]`); a = "mix";
    } else a = "mu";
  }

  onStep("Editing your video", 0);
  const prog = ({ time }) => { const s = time / 1e6; if (s > 0) onStep("Editing your video", Math.min(0.99, s / total)); };
  engine.on("progress", prog);
  const args = ["-hide_banner", ...inputs, "-filter_complex", g.join(";"), "-map", `[${v}]`];
  if (a) args.push("-map", `[${a}]`, "-c:a", "aac", "-b:a", "128k", "-ar", "48000");
  args.push("-t", total.toFixed(3), "-c:v", "libx264", "-preset", "ultrafast", "-crf", "24", "-pix_fmt", "yuv420p", "-r", "30", "-movflags", "+faststart", "out.mp4");
  let code;
  try { code = await engine.exec(args); }
  finally { engine.off("progress", prog); }
  const tail = logs.slice(-12).join("\n");
  for (const f of ["in.mp4", "subs.ass", "music.mp3"]) await engine.deleteFile(f).catch(() => {});
  if (code !== 0) { console.error("ffmpeg failed", code, tail); throw new Error("The edit failed while rendering. Try a simpler edit or a shorter clip."); }
  const out = await engine.readFile("out.mp4");
  await engine.deleteFile("out.mp4").catch(() => {});
  onStep("Done", 1);
  return { blob: new Blob([out.buffer], { type: "video/mp4" }), duration: total, words: cachedWords || null, size: [W, H] };
}

// Exposed for debugging and tests.
export const _internals = { logs: () => logs.slice(-40), probe, silences, keepParts, remap, buildAss, chunk, loadCore };
