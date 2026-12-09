"use client";
// Free, in-browser video editor: runs FFmpeg (ffmpeg.wasm) on the user's own computer,
// so no paid render server is needed. Only the steps in lib/recipe.js are possible.
import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";
import { COLORS } from "./recipe";

const CORE = "0.12.10";
const FONTS = ["Anton-Regular.ttf", "Poppins-SemiBold.ttf"];
let engine = null, loading = null, logs = [], loadedSrc = null;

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

async function run(args) { logs = []; await engine.exec(args); return logs.join("\n"); }

async function loadSource(srcUrl) {
  if (loadedSrc === srcUrl) return;
  await engine.deleteFile("src").catch(() => {});
  await engine.writeFile("src", await fetchFile(srcUrl));
  loadedSrc = srcUrl;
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

async function extractVoice(input, name) {
  await run(["-hide_banner", "-i", input, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "40k", "-t", "480", name]);
  const a = await engine.readFile(name);
  await engine.deleteFile(name).catch(() => {});
  return new Blob([a.buffer], { type: "audio/mpeg" });
}

/**
 * Looks at the clip before planning: size, sound, pauses and (with a Groq key) what is said.
 * Returns facts in seconds of the original clip.
 */
export async function analyze({ srcUrl, transcribe, onStep = () => {} }) {
  onStep("Loading the video editor (first time takes a moment)");
  await loadEngine();
  onStep("Reading your clip");
  await loadSource(srcUrl);
  const info = probe(await run(["-hide_banner", "-i", "src"]));
  if (!info.duration) throw new Error("Could not read this file. Is it a normal MP4 or MP3?");
  let quiet = [], words = [], captionsError = null;
  if (info.hasAudio) {
    onStep("Finding the pauses");
    quiet = silences(await run(["-hide_banner", "-i", "src", "-vn", "-af", "silencedetect=noise=-32dB:d=0.45", "-f", "null", "-"]), info.duration);
    if (transcribe) {
      onStep("Listening to what is said");
      try { words = (await transcribe(await extractVoice("src", "voice.mp3"))) || []; }
      catch (e) { captionsError = e.message; }
    }
  }
  // A few small stills, so the planner can see the clip (for example text already burned in).
  const frames = [];
  if (info.hasVideo) {
    onStep("Looking at the picture");
    for (const t of [0.2, 0.5, 0.8]) {
      await run(["-hide_banner", "-ss", (info.duration * t).toFixed(2), "-i", "src", "-frames:v", "1", "-vf", "scale=320:-2", "-q:v", "6", "still.jpg"]);
      const d = await engine.readFile("still.jpg").catch(() => null);
      await engine.deleteFile("still.jpg").catch(() => {});
      if (d?.length) { let b = ""; for (let i = 0; i < d.length; i += 0x8000) b += String.fromCharCode(...d.subarray(i, i + 0x8000)); frames.push(btoa(b)); }
    }
  }
  const quietSeconds = quiet.reduce((n, [a, b]) => n + (b - a), 0);
  return { ...info, quiet, quietSeconds, words, captionsError, frames };
}

// ---------- deciding what to keep ----------
const FILLER = /^(u+m+|u+h+m*|e+r+m*|a+h+|hmm+|mm+|uh-huh)[,.!?]*$/i;
const norm = w => w.toLowerCase().replace(/[^a-z0-9']/g, "");

// Parts of the original to remove, each tagged with why. Seconds of the original clip.
function removals(facts, r, t0, t1) {
  const out = [];
  const words = facts.words || [];
  if (r.removePauses) {
    const pad = 0.12;
    for (const [a, b] of facts.quiet || []) if (b - a - 2 * pad >= 0.25) out.push([a + pad, b - pad, "pause"]);
    // Pauses with music under them are not silent, so also use the gaps between spoken words.
    for (let i = 0; i + 1 < words.length; i++) {
      const a = words[i].e + pad, b = words[i + 1].s - pad;
      if (b - a >= 0.3) out.push([a, b, "pause"]);
    }
    if (words.length) {
      if (words[0].s - 0.2 - t0 >= 0.4) out.push([t0, words[0].s - 0.2, "pause"]);
      const last = words[words.length - 1].e + 0.35;
      if (t1 - last >= 0.6) out.push([last, t1, "pause"]);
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
  // What was removed, for the "what changed" list.
  const kept = parts.reduce((n, [a, b]) => n + (b - a), 0);
  const by = { pause: 0, filler: 0, cut: 0 }; let fillers = 0;
  let last = t0;
  for (const [a, b, k] of rem) { const s = Math.max(a, last); if (b > s) { by[k] += b - s; last = b; } if (k === "filler") fillers++; }
  return { parts, kept, removed: by, fillers };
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

// Output times where the zoom changes: new sentences and jump cuts, at least 1.5 s apart.
function zoomSpans(words, parts, speed, total) {
  const marks = [];
  let acc = 0; for (const [a, b] of parts) { if (acc > 0) marks.push(acc / speed); acc += b - a; }
  words.forEach((w, i) => { if (i && /[.!?]$/.test(words[i - 1].w)) marks.push(w.s); });
  if (!marks.length) for (let t = 3; t < total; t += 3) marks.push(t);
  marks.sort((a, b) => a - b);
  const cuts = []; let lastT = 0;
  for (const t of marks) if (t - lastT >= 1.5 && total - t >= 1) { cuts.push(t); lastT = t; }
  const spans = []; const edges = [0, ...cuts, total];
  for (let i = 1; i < edges.length - 1; i += 2) spans.push([edges[i], edges[i + 1]]);
  return spans;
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

/**
 * facts: from analyze(). recipe: from lib/recipe.js. musicUrl / voiceUrl: chosen MP3 / AI voiceover (WAV) or null.
 * onStep(text, fraction) reports progress.
 * Returns { blob, duration, size, report, kind: "video" | "audio" }.
 */
export async function renderEdit({ srcUrl, facts, recipe: r, musicUrl, voiceUrl, transcribe, onStep = () => {} }) {
  onStep("Loading the video editor", 0);
  await loadEngine();
  await loadSource(srcUrl);
  const audioOut = !facts.hasVideo && r.output === "audio";
  const { parts, kept, removed, fillers } = keepParts(facts, r);
  let total = kept / r.speed;
  const vidTotal = total;
  const inputs = ["-i", "src"]; let nextInput = 1;
  const g = [];

  // ----- sound -----
  let a = null, words = [], voiceIn = null;
  const sel = between(parts);
  if (r.voiceover && voiceUrl) {
    onStep("Adding the new voiceover", 0);
    await engine.writeFile("voice.wav", await fetchFile(voiceUrl));
    const vd = durationOf(await run(["-hide_banner", "-i", "voice.wav"]));
    total = Math.min(r.maxLength || 600, vd + 0.4);
    if (transcribe && !audioOut) {
      try { words = ((await transcribe(await extractVoice("voice.wav", "v16.mp3"))) || []).map(w => ({ ...w, s: w.s + 0.1, e: w.e + 0.1 })); } catch {}
    }
    if (!words.length) words = estimateWords(r.voiceover.script, vd).map(w => ({ ...w, s: w.s + 0.1, e: w.e + 0.1 }));
    voiceIn = nextInput++; inputs.push("-i", "voice.wav");
    g.push(`[${voiceIn}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=100|100,apad[vo0]`); a = "vo0";
  } else if (facts.hasAudio && r.keepVoice) {
    g.push(`[0:a]aresample=48000,aformat=channel_layouts=stereo,aselect='${sel}',asetpts=N/SR/TB${r.speed !== 1 ? `,atempo=${r.speed}` : ""}[a0]`); a = "a0";
    words = remap(facts.words || [], parts, r.speed);
  }
  if (a && r.loudness) { g.push(`[${a}]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[ln]`); a = "ln"; }
  if (r.music && musicUrl) {
    onStep("Adding your music", 0);
    await engine.writeFile("music.mp3", await fetchFile(musicUrl));
    const mi = nextInput++; inputs.push("-stream_loop", "-1", "-i", "music.mp3");
    g.push(`[${mi}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${r.music.volume}[mu]`);
    if (a && r.music.duck) {
      g.push(`[${a}]asplit[vx][sc]`, `[mu][sc]sidechaincompress=threshold=0.03:ratio=8:attack=15:release=400[duck]`, `[vx][duck]amix=inputs=2:duration=first:normalize=0[mix]`);
      a = "mix";
    } else if (a) { g.push(`[${a}][mu]amix=inputs=2:duration=first:normalize=0[mix]`); a = "mix"; }
    else a = "mu";
  }

  // ----- picture -----
  let v = null, W = 0, H = 0;
  if (!audioOut) {
    [W, H] = frameSize(facts, r);
    if (facts.hasVideo) {
      let chain = `[0:v]fps=30,format=yuv420p`;
      if (r.hideOldText !== "none") {
        const [y, h] = BANDS[r.hideOldText];
        chain += `,split[o0][o1];[o1]crop=iw:ih*${h}:0:ih*${y},boxblur=22:4[ob];[o0][ob]overlay=0:H*${y}`;
      }
      chain += `,select='${sel}',setpts=N/30/TB`;
      if (r.speed !== 1) chain += `,setpts=PTS/${r.speed},fps=30`;
      if (total > vidTotal + 0.05) {
        // The new voice is longer than the picture: slow the picture a little (to 0.7x at most), then hold the last frame.
        const slow = Math.max(0.7, vidTotal / total);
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
      if (r.look !== "none" && LOOK_FILTERS[r.look]) { g.push(`[${v}]${LOOK_FILTERS[r.look]}[lk]`); v = "lk"; }
      if (r.zoom === "punch") {
        const spans = zoomSpans(words, r.voiceover ? [[0, total]] : parts, r.voiceover ? 1 : r.speed, total);
        if (spans.length) {
          const cond = spans.map(([s, e]) => `between(on,${Math.round(s * 30)},${Math.round(e * 30) - 1})`).join("+");
          g.push(`[${v}]zoompan=z='if(${cond},1.14,1)':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)*0.4':d=1:s=${W}x${H}:fps=30,setsar=1[zm]`); v = "zm";
        }
      }
    } else {
      // Audio only: a coloured background with a moving sound wave.
      const bg = (COLORS[r.background] || COLORS.navy).replace("#", "0x");
      g.push(`color=c=${bg}:s=${W}x${H}:r=30:d=${total.toFixed(3)}[bgc]`);
      if (a) {
        g.push(`[${a}]asplit[aout][aw]`, `[aw]showwaves=s=${W}x${Math.round(H * 0.16)}:mode=cline:rate=30:colors=white[wv]`,
          `[bgc][wv]overlay=0:${Math.round(H * 0.4)}:shortest=1,format=yuv420p[wvv]`);
        a = "aout"; v = "wvv";
      } else v = "bgc";
    }
    if ((r.captions.on && words.length) || r.hook) {
      await engine.writeFile("subs.ass", new TextEncoder().encode(buildAss(W, H, r, words, total)));
      g.push(`[${v}]ass=subs.ass:fontsdir=/fonts[sub]`); v = "sub";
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
  let code;
  try { code = await engine.exec(args); }
  finally { engine.off("progress", prog); }
  const tail = logs.slice(-15).join("\n");
  for (const f of ["subs.ass", "music.mp3", "voice.wav"]) await engine.deleteFile(f).catch(() => {});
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
  if (!audioOut && facts.hasVideo && (W !== facts.w || H !== facts.h)) report.push(`Frame: ${facts.w}×${facts.h} → ${W}×${H}`);
  if (!audioOut && r.zoom === "punch" && facts.hasVideo) report.push("Added punch-in zooms");
  if (!audioOut && r.look !== "none" && facts.hasVideo) report.push(`Colour look: ${r.look}`);
  if (r.voiceover) report.push("New AI voiceover");
  if (!audioOut && r.captions.on) report.push(words.length ? `Captions: ${words.length} words` : "Captions skipped: no speech found");
  if (r.music && musicUrl) report.push("Music added");
  return {
    blob: new Blob([data.buffer], { type: audioOut ? "audio/mpeg" : "video/mp4" }),
    duration: total, size: [W, H], report, kind: audioOut ? "audio" : "video",
  };
}

// Exposed for debugging and tests.
export const _internals = { logs: () => logs.slice(-40), probe, silences, keepParts, removals, remap, buildAss, chunk, zoomSpans, loadCore };
