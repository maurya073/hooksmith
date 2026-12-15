import { NextResponse } from "next/server";
import { generate, providers } from "@/lib/llm";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Rewrites caption words in another alphabet, one word for one word, so every word keeps its timing:
// "hindi" = Devanagari letters, "hinglish" = Hindi written in English letters (how most Indian Reels caption).
const HOW = {
  hindi: "Write each word in Hindi Devanagari letters (transliterate; translate only words written in Urdu or English script that a Hindi speaker would write in Devanagari, keep English brand names and numbers as they are)",
  hinglish: "Write each word in English letters the way Indians type Hinglish on Instagram (for example है -> hai, नहीं -> nahi, क्या -> kya). Keep English words as they are. Do not translate",
};

export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const to = HOW[b.to] ? b.to : null;
  const words = (Array.isArray(b.words) ? b.words : []).map(w => String(w).slice(0, 40)).slice(0, 2500);
  if (!to || !words.length) return NextResponse.json({ error: "Nothing to convert." }, { status: 400 });
  if (!providers().length) return NextResponse.json({ error: "Hindi and Hinglish captions need a free GEMINI_API_KEY or GROQ_API_KEY." }, { status: 503 });
  const out = [];
  try {
    for (let i = 0; i < words.length; i += 150) {
      const part = words.slice(i, i + 150);
      const ask = `${HOW[to]}. Keep punctuation attached to its word. You get ${part.length} words as a JSON array; return ONLY a JSON array of exactly ${part.length} strings, one for each word, in the same order.\n${JSON.stringify(part)}`;
      // An answer with the wrong number of words goes to the next AI model.
      const read = t => {
        const j = JSON.parse(t.slice(t.indexOf("["), t.lastIndexOf("]") + 1));
        if (!Array.isArray(j) || j.length !== part.length) throw new Error(`${j?.length} words back for ${part.length}`);
        return j.map((x, k) => String(x || "").trim().slice(0, 40) || part[k]);
      };
      const got = await generate(ask, { check: read, budget: 25000 }).then(read).catch(() => null);
      out.push(...(got || part));   // a part that will not line up keeps its original words
    }
    return NextResponse.json({ words: out });
  } catch (e) {
    console.error("script error", e?.message);
    return NextResponse.json({ error: "Could not convert the captions right now." }, { status: 502 });
  }
}
