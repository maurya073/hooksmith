export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The AI watches a small, low-resolution copy of the clip (free Gemini video understanding)
// and writes shot notes like an editor: what happens when, where the important thing is,
// the payoff moment, and the boring stretches.
const MODELS = ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-flash-latest"];
const KINDS = ["setup", "action", "reveal", "reaction", "boring", "talking"];

export async function POST(req) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return Response.json({ error: "Needs a free GEMINI_API_KEY.", nokey: true }, { status: 503 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("video");
  const duration = Number(form?.get("duration")) || 0;
  if (!file || typeof file === "string") return Response.json({ error: "No video." }, { status: 400 });
  if (file.size > 3.5 * 1024 * 1024) return Response.json({ error: "Preview too large." }, { status: 413 });
  const data = Buffer.from(await file.arrayBuffer()).toString("base64");
  const ask = `You are a senior short-form video editor watching raw footage (${duration.toFixed(1)} s long). Make shot notes.
Return ONLY JSON: {"summary":"one sentence","moments":[{"start":s,"end":s,"kind":"${KINDS.join("|")}","what":"<=10 words","focus":{"x":0-1,"y":0-1},"energy":1-5}]}
- Cover the whole video with consecutive moments of 1-4 s.
- focus: centre of the most important thing in that moment (the hand, the object, the face), as fractions of width and height. Be precise.
- "reveal": the payoff (the lid pops, the result, the punchline). "boring": nothing important happens and no one speaks (good to speed up).`;
  let last = "";
  // Free Gemini can hang when it is busy: give each model a time limit and stop well before the hosting limit.
  const until = Date.now() + 45000;
  for (const model of [process.env.GEMINI_VIDEO_MODEL, ...MODELS].filter(Boolean)) {
    const left = until - Date.now();
    if (left < 5000) { last = "out of time"; break; }
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ parts: [{ inlineData: { mimeType: "video/mp4", data } }, { text: ask }] }], generationConfig: { maxOutputTokens: 4000 } }),
      signal: AbortSignal.timeout(Math.min(25000, left)),
    }).catch(e => ({ ok: false, status: 0, text: async () => String(e) }));
    if (!r.ok) { last = r.status + " " + (await r.text()).slice(0, 160); if ([400, 401, 403].includes(r.status)) break; continue; }
    try {
      const t = ((await r.json()).candidates?.[0]?.content?.parts || []).map(x => x.text || "").join("");
      const j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
      const n = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || 0));
      const moments = (Array.isArray(j.moments) ? j.moments : []).slice(0, 60).map(m => ({
        start: n(m.start, 0, duration || 3600), end: n(m.end, 0, duration || 3600),
        kind: KINDS.includes(m.kind) ? m.kind : "talking", what: String(m.what || "").slice(0, 80),
        focus: { x: n(m.focus?.x ?? 0.5, 0, 1), y: n(m.focus?.y ?? 0.5, 0, 1) }, energy: Math.round(n(m.energy ?? 3, 1, 5)),
      })).filter(m => m.end > m.start);
      return Response.json({ summary: String(j.summary || "").slice(0, 200), moments, model });
    } catch (e) { last = "bad answer"; }
  }
  console.error("watch error", last);
  return Response.json({ error: "The AI could not watch the video right now." }, { status: 502 });
}
