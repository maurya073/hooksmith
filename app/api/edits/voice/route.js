import { VOICES } from "@/lib/recipe";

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

export async function POST(req) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return err("A new voiceover needs a free GEMINI_API_KEY in the settings (aistudio.google.com/apikey).", 503);
  const b = await req.json().catch(() => ({}));
  const script = String(b.script || "").replace(/\s+/g, " ").trim().slice(0, 900);
  if (script.length < 3) return err("The voiceover has no words.", 400);
  const voice = VOICES[b.voice] ? b.voice : "Puck";
  const models = [...new Set([process.env.GEMINI_TTS_MODEL, ...MODELS].filter(Boolean))];
  let last = "";
  for (const model of models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: script }] }],   // only the script: any instruction here gets read aloud
        generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
      }),
    });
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
    if (r.status === 429) return err("The free voice limit is used up for now. Try again in a minute.", 429);
    if (r.status === 400 || r.status === 401 || r.status === 403) break;
  }
  console.error("voice error", last);
  return err("Could not make the voiceover right now. Try again.", 502);
}
