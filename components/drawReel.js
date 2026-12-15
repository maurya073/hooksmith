"use client";
// The drawn ("faceless") look for a Reel: every line of the voiceover gets its own animated scene,
// drawn in code on a canvas and recorded as video in the browser (free, no stock footage, no AI images).
// The Reel engine then adds the voice, captions, music and end card on top, as for stock clips.
//
// A scene is built from the line's plan: one emoji that pictures the moment, and a mood
// (problem: red warning, shake; fix: green tick and sparkles; cta: a ringing call button; neutral: rays).
// A number said in the line ("in 20 minutes") also gets a counting badge.

const W = 720, H = 1280, FPS = 30;
const CX = W / 2, CY = Math.round(H * 0.41);   // the art sits above the captions (bottom) and below the hook (top)

const PALETTES = {
  problem: ["#2a0f1f", "#5b1730", "#ff4d6d"],
  fix: ["#062a2f", "#0b5563", "#2ee6a6"],
  cta: ["#1d1240", "#3b1f8f", "#ffd23f"],
  neutral: ["#0d1b3d", "#1f3b8f", "#5ac8ff"],
};
const FALLBACK_EMOJI = { problem: "😟", fix: "🔧", cta: "📞", neutral: "💡" };
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const TEXT_FONT = '800 {s}px "Space Grotesk","Inter",system-ui,sans-serif';

// Easing: a quick pop that overshoots a little and settles.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const easeOut = t => 1 - Math.pow(1 - clamp(t), 3);
const pop = t => { t = clamp(t); const c = 1.70158 * 1.4; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const rnd = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// A number with its unit in the line, e.g. "20 minutes" → { n: 20, unit: "MIN" }.
const WORD_NUMS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90, hundred: 100 };
function numberIn(say) {
  say = String(say).replace(/\b(two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|fifty|sixty|ninety|hundred)\b/gi, w => WORD_NUMS[w.toLowerCase()]);
  const m = String(say).match(/\b(\d{1,4})\s*(minutes?|mins?|hours?|hrs?|days?|years?|%|percent|seconds?|weeks?)\b/i);
  if (!m) return null;
  const u = m[2].toLowerCase();
  const unit = u.startsWith("min") ? "MIN" : u.startsWith("h") ? "HRS" : u.startsWith("d") ? "DAYS" : u.startsWith("y") ? "YEARS" : u.startsWith("s") ? "SEC" : u.startsWith("w") ? "WEEKS" : "%";
  return { n: Number(m[1]), unit };
}

function background(g, pal, t, k, accentPhase) {
  const grad = g.createLinearGradient(0, 0, W * 0.3, H);
  grad.addColorStop(0, pal[0]); grad.addColorStop(1, pal[1]);
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  // Soft floating light blobs.
  const r = rnd(k * 97 + 13);
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 5; i++) {
    const bx = r() * W + Math.sin(t * 0.6 + i) * 40, by = r() * H * 0.9 + Math.cos(t * 0.5 + i * 2) * 50, br = 160 + r() * 220;
    const rg = g.createRadialGradient(bx, by, 0, bx, by, br);
    rg.addColorStop(0, pal[2] + "33"); rg.addColorStop(1, pal[2] + "00");
    g.fillStyle = rg; g.beginPath(); g.arc(bx, by, br, 0, Math.PI * 2); g.fill();
  }
  g.globalCompositeOperation = "source-over";
  // Fine dots for texture.
  g.fillStyle = "rgba(255,255,255,0.05)";
  for (let y = 40; y < H; y += 48) for (let x = (y / 48) % 2 ? 24 : 0; x < W; x += 48) { g.beginPath(); g.arc(x, y, 2, 0, Math.PI * 2); g.fill(); }
}

function rays(g, color, t, alpha) {
  g.save(); g.translate(CX, CY); g.rotate(t * 0.25);
  g.fillStyle = color; g.globalAlpha = alpha;
  for (let i = 0; i < 12; i++) {
    g.rotate(Math.PI / 6);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(-40, -560); g.lineTo(40, -560); g.closePath(); g.fill();
  }
  g.restore(); g.globalAlpha = 1;
}

// An emoji as a die-cut sticker: a thick white outline around its shape, cached per emoji and size.
const stickers = new Map();
function stickerImg(emoji, size) {
  const key = emoji + size;
  if (stickers.has(key)) return stickers.get(key);
  const pad = Math.round(size * 0.16), S = size + pad * 2;
  const art = document.createElement("canvas"); art.width = art.height = S;
  const a = art.getContext("2d");
  a.font = `${size}px ${EMOJI_FONT}`; a.textAlign = "center"; a.textBaseline = "middle";
  a.fillText(emoji, S / 2, S / 2 + size * 0.06);
  const white = document.createElement("canvas"); white.width = white.height = S;
  const w = white.getContext("2d");
  w.drawImage(art, 0, 0); w.globalCompositeOperation = "source-in"; w.fillStyle = "#fff"; w.fillRect(0, 0, S, S);
  const out = document.createElement("canvas"); out.width = out.height = S;
  const o = out.getContext("2d"), r = Math.max(6, size * 0.045);
  for (let i = 0; i < 16; i++) { const an = (i / 16) * Math.PI * 2; o.drawImage(white, Math.cos(an) * r, Math.sin(an) * r); }
  o.drawImage(art, 0, 0);
  stickers.set(key, out);
  return out;
}

function sticker(g, emoji, x, y, size, scale, rot, shadow = true) {
  if (scale <= 0.01) return;
  const img = stickerImg(emoji, size);
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(scale, scale);
  if (shadow) { g.shadowColor = "rgba(0,0,0,0.4)"; g.shadowBlur = 30; g.shadowOffsetY = 18; }
  g.drawImage(img, -img.width / 2, -img.height / 2);
  g.restore();
}

// The line's key word, huge and faint behind the picture, drifting slowly.
function bigWord(g, word, t, dur, accent) {
  if (!word) return;
  g.save();
  let size = 200; g.font = TEXT_FONT.replace("{s}", size);
  const w = g.measureText(word).width;
  if (w > W * 1.15) { size = Math.round(size * W * 1.15 / w); g.font = TEXT_FONT.replace("{s}", size); }
  const x = CX + 70 - 140 * (t / Math.max(1, dur)), a = easeOut(clamp(t / 0.5));
  g.textAlign = "center"; g.textBaseline = "middle";
  g.globalAlpha = 0.16 * a; g.fillStyle = accent; g.fillText(word, x, CY + 10);
  g.globalAlpha = 0.28 * a; g.lineWidth = 3; g.strokeStyle = "#ffffff"; g.strokeText(word, x, CY + 10);
  g.restore();
}

function groundShadow(g, scale) {
  if (scale <= 0.01) return;
  g.save(); g.translate(CX, CY + 215); g.scale(scale, scale);
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, 180);
  rg.addColorStop(0, "rgba(0,0,0,0.42)"); rg.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = rg; g.scale(1, 0.18); g.beginPath(); g.arc(0, 0, 180, 0, Math.PI * 2); g.fill();
  g.restore();
}

// Short speed lines bursting out from a point (an impact).
function impact(g, x, y, t, color) {
  if (t < 0 || t > 0.35) return;
  const p = t / 0.35;
  g.save(); g.translate(x, y); g.strokeStyle = color; g.lineWidth = 9 * (1 - p); g.lineCap = "round";
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI * 0.9 + (i / 6) * Math.PI * 0.8, r0 = 30 + p * 40, r1 = r0 + 50 * (1 - p);
    g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); g.stroke();
  }
  g.restore();
}

// Sound waves on both sides of a ringing phone.
function waves(g, t, color) {
  g.save(); g.strokeStyle = color; g.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const p = (t * 1.4 + i / 3) % 1, r = 200 + p * 140;
    g.globalAlpha = 0.85 * (1 - p); g.lineWidth = 14 * (1 - p) + 3;
    g.beginPath(); g.arc(CX, CY, r, -0.5, 0.5); g.stroke();
    g.beginPath(); g.arc(CX, CY, r, Math.PI - 0.5, Math.PI + 0.5); g.stroke();
  }
  g.restore();
}

function badge(g, x, y, r, fill, draw, scale) {
  if (scale <= 0.01) return;
  g.save(); g.translate(x, y); g.scale(scale, scale);
  g.shadowColor = "rgba(0,0,0,0.35)"; g.shadowBlur = 20; g.shadowOffsetY = 8;
  g.fillStyle = fill; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
  g.shadowColor = "transparent"; g.lineWidth = 8; g.strokeStyle = "#fff"; g.stroke();
  draw(g, r); g.restore();
}
const tick = (g, r) => { g.strokeStyle = "#fff"; g.lineWidth = r * 0.22; g.lineCap = "round"; g.lineJoin = "round"; g.beginPath(); g.moveTo(-r * 0.42, 0); g.lineTo(-r * 0.1, r * 0.32); g.lineTo(r * 0.45, -r * 0.34); g.stroke(); };
const bang = (g, r) => { g.fillStyle = "#fff"; g.font = TEXT_FONT.replace("{s}", Math.round(r * 1.3)); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("!", 0, r * 0.06); };

function sparkles(g, t, color, seed) {
  if (t < 0 || t > 1.2) return;
  const r = rnd(seed);
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2, d = 230 + easeOut(t) * (120 + r() * 140), s = (1 - clamp(t / 1.2)) * (8 + r() * 10);
    const x = CX + Math.cos(a) * d, y = CY + Math.sin(a) * d;
    g.fillStyle = i % 3 ? color : "#ffffff";
    g.save(); g.translate(x, y); g.rotate(a + t * 4);
    g.beginPath(); for (let j = 0; j < 4; j++) { g.rotate(Math.PI / 2); g.lineTo(0, -s * 2); g.lineTo(s * 0.5, -s * 0.5); } g.closePath(); g.fill();
    g.restore();
  }
}

function pill(g, text, y, scale, fill, ink) {
  if (scale <= 0.01) return;
  g.save(); g.translate(CX, y); g.scale(scale, scale);
  g.font = TEXT_FONT.replace("{s}", 46); const w = g.measureText(text).width + 90;
  g.shadowColor = "rgba(0,0,0,0.35)"; g.shadowBlur = 24; g.shadowOffsetY = 10;
  g.fillStyle = fill; g.beginPath(); g.roundRect(-w / 2, -48, w, 96, 48); g.fill();
  g.shadowColor = "transparent"; g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 0, 3);
  g.restore();
}

function counter(g, num, t, accent) {
  const s = pop(clamp((t - 0.25) / 0.45));
  if (s <= 0.01) return;
  const shown = Math.round(num.n * easeOut(clamp((t - 0.3) / 1.0)));
  g.save(); g.translate(CX - 195, CY - 185); g.rotate(0.12); g.scale(s, s);
  g.shadowColor = "rgba(0,0,0,0.4)"; g.shadowBlur = 24; g.shadowOffsetY = 10;
  g.fillStyle = accent; g.beginPath(); g.roundRect(-110, -78, 220, 156, 34); g.fill();
  g.shadowColor = "transparent"; g.fillStyle = "#101418"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = TEXT_FONT.replace("{s}", 78); g.fillText(String(shown), 0, -14);
  g.font = TEXT_FONT.replace("{s}", 30); g.fillText(num.unit, 0, 44);
  g.restore();
}

// Draws one frame of scene k at time t seconds into the scene (of length dur).
function drawScene(g, sc, k, t, dur, cta) {
  const pal = PALETTES[sc.mood] || PALETTES.neutral, accent = pal[2];
  background(g, pal, t + k * 3, k);
  if (sc.mood !== "problem") rays(g, accent, t + k, 0.06);
  if (sc.mood === "problem") {   // a pulsing warning ring
    const p = (t * 1.2) % 1;
    g.strokeStyle = accent; g.globalAlpha = 0.5 * (1 - p); g.lineWidth = 10;
    g.beginPath(); g.arc(CX, CY, 220 + p * 170, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
  }
  bigWord(g, sc.word, t, dur, accent);
  if (sc.mood === "cta") waves(g, t, accent);

  // The hero pops in, then floats; problems shake as they land, calls ring, fixes take a hit from the tool.
  const inS = pop(clamp(t / 0.45));
  const bob = Math.sin(t * 2.2);
  let rot = Math.sin(t * 1.4) * 0.05, dx = 0;
  if (sc.mood === "problem" && t < 0.9) rot += Math.sin(t * 40) * 0.09 * (1 - t / 0.9);
  if (sc.mood === "cta") rot += Math.sin(t * 30) * 0.07 * (Math.sin(t * 3) > 0.3 ? 1 : 0);
  const swing = sc.mood === "fix" && sc.prop ? Math.sin((t - 0.6) * 9) : 0;   // the tool's swing; it hits at the peaks
  if (sc.mood === "fix" && sc.prop && t > 0.6 && swing > 0.92) dx = -10;    // the hero gets nudged by the hit
  const push = 1 + 0.07 * (t / Math.max(1, dur));   // a slow camera push in
  groundShadow(g, inS * (1 - bob * 0.04));
  sticker(g, sc.emoji, CX + dx, CY + bob * 10, 300, inS * push, rot);

  if (sc.prop) {
    if (sc.mood === "fix") {   // the tool flies in, then works on the hero
      const e = easeOut(clamp((t - 0.15) / 0.45));
      const px = CX + 175 + (1 - e) * 360, py = CY - 135 - (1 - e) * 120;
      sticker(g, sc.prop, px, py, 150, e > 0 ? 1 : 0, -0.5 + (t > 0.6 ? swing * 0.45 : 0));
      if (t > 0.6) impact(g, CX + 95, CY - 70, ((t - 0.6) * 9 / (Math.PI * 2) % 1) * 0.7 - 0.12, "#ffffff");
    } else if (sc.mood === "problem") {   // the trouble keeps coming: three copies falling past
      for (let i = 0; i < 3; i++) {
        const p = ((t * 0.7 + i / 3) % 1), x = CX + [-190, 210, -60][i], y = CY - 470 + p * 360;
        g.globalAlpha = Math.sin(p * Math.PI) * clamp(t / 0.4);
        sticker(g, sc.prop, x, y, 90, 1, Math.sin(t * 3 + i) * 0.3, false);
      }
      g.globalAlpha = 1;
    } else {   // neutral and cta: two small copies orbit the hero
      for (let i = 0; i < 2; i++) {
        const a = t * 1.1 + i * Math.PI, e = pop(clamp((t - 0.25 - i * 0.1) / 0.4));
        sticker(g, sc.prop, CX + Math.cos(a) * 260, CY + Math.sin(a) * 95 - 40, 100, e, Math.sin(a) * 0.2);
      }
    }
  }

  const bS = pop(clamp((t - (sc.mood === "fix" ? 0.9 : 0.35)) / 0.4));
  if (sc.mood === "problem") badge(g, CX + 150, CY - 165, 56, accent, bang, bS);
  if (sc.mood === "fix") { badge(g, CX + 150, CY + 150, 60, "#16c784", tick, bS); sparkles(g, t - 0.9, accent, k * 31 + 7); }
  if (sc.mood === "cta" && cta) pill(g, cta, CY + 320, pop(clamp((t - 0.3) / 0.45)), accent, "#141414");
  if (sc.num) counter(g, sc.num, t, accent);

  // A soft dark band under the captions so they always read well.
  const v = g.createLinearGradient(0, H * 0.68, 0, H);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.45)");
  g.fillStyle = v; g.fillRect(0, H * 0.68, W, H * 0.32);
}

function recorderType() {
  for (const t of ["video/mp4;codecs=avc1.42E01F", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"])
    if (window.MediaRecorder?.isTypeSupported?.(t)) return t;
  return "";
}

/**
 * Records the drawn Reel: lines [{say, emoji, mood}], seconds [per line], cta (end-screen words).
 * Runs in real time (a 30 s Reel takes about 30 s); the tab must stay open and visible.
 * Returns { url, starts } (starts: where each scene begins, for the editor's cuts).
 */
export async function drawReel({ lines, seconds, cta = "", onStep = () => {} }) {
  const scenes = lines.map(toScene);
  const starts = []; let acc = 0;
  for (const s of seconds) { starts.push(+acc.toFixed(3)); acc += s; }
  const total = acc;

  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  await document.fonts?.ready;
  const type = recorderType();
  if (!type || !cv.captureStream) throw new Error("This browser cannot record the drawn Reel. Try Chrome.");
  const stream = cv.captureStream(FPS);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8_000_000 });
  const chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const stopped = new Promise(ok => { rec.onstop = ok; });

  const frame = t => {
    let k = starts.findIndex((s, i) => t >= s && (i === starts.length - 1 || t < starts[i + 1]));
    if (k < 0) k = scenes.length - 1;
    drawScene(g, scenes[k], k, t - starts[k], seconds[k], cta);
  };
  frame(0);
  rec.start(500);
  const t0 = performance.now();
  await new Promise(done => {
    // Drawn by a timer (not only on screen refreshes), so the recording keeps its pace.
    const id = setInterval(() => {
      const t = (performance.now() - t0) / 1000;
      if (t >= total) { clearInterval(id); frame(total - 0.001); done(); return; }
      frame(t);
      onStep(`Drawing the scenes (${Math.min(scenes.length, starts.filter(s => s <= t).length)} of ${scenes.length})`, t / total);
    }, 1000 / FPS);
  });
  await new Promise(r => setTimeout(r, 300));
  rec.stop(); await stopped;
  stream.getTracks().forEach(tr => tr.stop());
  const blob = new Blob(chunks, { type: type.split(";")[0] });
  return { url: URL.createObjectURL(blob), starts, duration: total };
}

// The longest plain word of the line, for lines whose plan has no key word.
const keyWord = say => (String(say).match(/[\p{L}']{5,}/gu) || []).sort((a, b) => b.length - a.length)[0] || "";
function toScene(l) {
  const mood = PALETTES[l.mood] ? l.mood : "neutral";
  return {
    emoji: l.emoji || FALLBACK_EMOJI[mood] || "✨", prop: l.prop && l.prop !== l.emoji ? l.prop : "",
    mood, num: numberIn(l.say || ""), word: String(l.word || keyWord(l.say)).toUpperCase().slice(0, 12),
  };
}

// Development only: draws one still frame of a scene, so the look can be checked without recording.
export function drawStill(canvas, line, k, t, dur = 3, cta = "") {
  canvas.width = W; canvas.height = H;
  drawScene(canvas.getContext("2d"), toScene(line), k, t, dur, cta);
}
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") window.__hooksmithDraw = { drawReel, drawStill };
