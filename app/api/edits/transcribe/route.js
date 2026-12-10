import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Captions: the browser sends a small mono MP3 of the clip's sound (not the video),
// and Groq's free Whisper returns every word with its start and end time.
export async function POST(req) {
  const key = (process.env.GROQ_API_KEY || "").trim();
  if (!key) return NextResponse.json({ error: "Captions need a free GROQ_API_KEY (console.groq.com). Add it to your settings, then try again.", nokey: true }, { status: 503 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("audio");
  if (!file || typeof file === "string") return NextResponse.json({ error: "No audio received." }, { status: 400 });
  if (file.size > 4 * 1024 * 1024) return NextResponse.json({ error: "The clip is too long to caption (about 8 minutes is the limit)." }, { status: 413 });

  const fd = new FormData();
  fd.append("file", file, "audio.mp3");
  fd.append("model", process.env.GROQ_WHISPER_MODEL || "whisper-large-v3-turbo");
  fd.append("response_format", "verbose_json");
  fd.append("timestamp_granularities[]", "word");
  fd.append("timestamp_granularities[]", "segment");
  const lang = String(form.get("language") || "").trim();
  if (/^[a-z]{2}$/.test(lang)) fd.append("language", lang);
  try {
    const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST", headers: { Authorization: "Bearer " + key }, body: fd, signal: AbortSignal.timeout(45000) });
    if (!r.ok) {
      const t = (await r.text()).slice(0, 300);
      console.error("transcribe error", r.status, t);
      const msg = r.status === 429 ? "The free caption limit for now is used up. Wait a minute and try again." : r.status === 401 ? "The GROQ_API_KEY was refused. Check it in your settings." : "Captions failed this time. Try again.";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
    const j = await r.json();
    // Whisper "hears" stock phrases in music or silence ("Thank you.", "Thanks for watching"). Drop those when it is unsure.
    const HALLU = /^(thank you|thanks|thanks for watching|thank you for watching|bye|you|subscribe|please subscribe|subtitles by.*|\.+)$/i;
    const fake = (j.segments || []).filter(s => HALLU.test(String(s.text || "").trim().replace(/[.!?,]+$/, "").trim() || ".") && (Number(s.avg_logprob) < -0.45 || Number(s.no_speech_prob) > 0.3 || String(s.text || "").trim().length < 3));
    const words = (j.words || []).map(w => ({ w: String(w.word || "").trim(), s: Number(w.start), e: Number(w.end) }))
      .filter(w => w.w && /[\p{L}\p{N}]/u.test(w.w) && Number.isFinite(w.s) && Number.isFinite(w.e))
      .filter(w => !fake.some(s => w.s >= Number(s.start) - 0.05 && w.e <= Number(s.end) + 0.05));
    return NextResponse.json({ words, language: j.language || null, text: String(j.text || "").slice(0, 5000) });
  } catch (e) {
    console.error("transcribe error", e?.message);
    return NextResponse.json({ error: "Could not reach the caption service." }, { status: 502 });
  }
}
