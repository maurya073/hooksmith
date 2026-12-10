import { VOICES, VOICE_LIST } from "@/lib/recipe";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Free AI voiceover with Gemini text-to-speech. Returns a WAV file.
const MODELS = ["gemini-3.8-flash-tts", "gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts"];

function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

const err = (error, status) => Response.json({ error }, { status });

// Backup voice when Gemini's free limit is used up: Groq's Orpheus (free; the Groq account must accept
// its terms once at console.groq.com/playground?model=canopylabs%2Forpheus-v1-english).
const ORPHEUS = { Puck: "troy", Kore: "diana", Charon: "daniel", Aoede: "hannah", Fenrir: "austin", Leda: "autumn" };
async function groqVoice(script, voice) {
  const key = (process.env.GROQ_API_KEY || "").trim();
  if (!key) return null;
  const r = await fetch("https://api.groq.com/openai/v1/audio/speech", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify({ model: process.env.GROQ_TTS_MODEL || "canopylabs/orpheus-v1-english", voice: ORPHEUS[voice] || (VOICE_LIST.find(v => v.id === voice)?.gender === "woman" ? "diana" : "troy"), input: script, response_format: "wav" }),
    signal: AbortSignal.timeout(25000),
  }).catch(() => null);
  if (!r) return null;
  if (!r.ok) { console.error("groq voice error", r.status, (await r.text()).slice(0, 200)); return null; }
  return Buffer.from(await r.arrayBuffer());
}

export async function POST(req) {
  const key = process.env.GEMINI_API_KEY;
  if (!key && !process.env.GROQ_API_KEY) return err("A new voiceover needs a free GEMINI_API_KEY in the settings (aistudio.google.com/apikey).", 503);
  const b = await req.json().catch(() => ({}));
  const script = String(b.script || "").replace(/\s+/g, " ").trim().slice(0, 900);
  if (script.length < 3) return err("The voiceover has no words.", 400);
  const voice = VOICES[b.voice] ? b.voice : "Puck";
  const models = [...new Set([process.env.GEMINI_TTS_MODEL, ...MODELS].filter(Boolean))];
  let last = "", limited = false;
  for (const model of key ? models : []) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: script }] }],   // only the script: any instruction here gets read aloud
        generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
      }),
      signal: AbortSignal.timeout(20000),
    }).catch(e => ({ ok: false, status: 503, text: async () => String(e.message || e) }));
    if (r.ok) {
      const j = await r.json();
      const part = (j.candidates?.[0]?.content?.parts || []).find(p => p.inlineData)?.inlineData;
      if (!part) { last = "no audio"; continue; }
      let buf = Buffer.from(part.data, "base64");
      const mime = String(part.mimeType || "");
      if (!/wav/i.test(mime) && buf.slice(0, 4).toString() !== "RIFF") buf = wav(buf, Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000);
      return new Response(buf, { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" } });
    }
    last = r.status + " " + (await r.text()).slice(0, 200);
    if (r.status === 429) { limited = true; continue; }   // each voice model has its own free limit
    if (r.status === 400 || r.status === 401 || r.status === 403) break;
  }
  // The backup voice only speaks English: Hindi (or any non-Latin) words would come out as gibberish.
  const backup = /[^\u0000-\u024F\s\p{P}\p{N}\p{S}]/u.test(script) ? null : await groqVoice(script, voice);
  if (backup) return new Response(backup, { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store", "X-Voice": "groq" } });
  if (limited) return err("The free voice limit is used up for now. Try again in a minute.", 429);
  console.error("voice error", last);
  return err("Could not make the voiceover right now. Try again.", 502);
}
