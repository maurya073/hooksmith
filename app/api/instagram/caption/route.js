import { NextResponse } from "next/server";
import { generate, providers } from "@/lib/llm";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const clean = (v, n) => String(v || "").replace(/\s+/g, " ").trim().slice(0, n);

// Writes an Instagram Reel caption with hashtags. Nothing is posted here: the person reads and edits it first.
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const video = clean(b.video, 120);
  const about = clean(b.about, 600);
  const brand = clean(b.brand, 60);
  const account = clean(b.account, 40);
  if (!video && !about) return NextResponse.json({ error: "Pick a video first." }, { status: 400 });
  if (!providers().length) return NextResponse.json({ error: "Writing captions needs a free GEMINI_API_KEY or GROQ_API_KEY." }, { status: 503 });

  const facts = [
    brand && `Business: ${brand}`,
    account && `Instagram account: @${account}`,
    video && `Video title: ${video}`,
    about && `What the person wrote about it (use these facts and keep their language, English, Hindi or Hinglish): ${about}`,
  ].filter(Boolean).join("\n");
  const ask = `Write one Instagram Reel caption for a small business.
${facts}

Rules:
- First line is a short hook that makes people stop scrolling. No quotation marks.
- Then 1 to 3 short lines that say what the Reel shows and one clear call to action (book, visit, order, follow or comment).
- Use at most 2 emojis.
- Do not invent prices, offers, addresses, phone numbers or claims that are not in the facts.
- End with one line of 5 to 8 relevant hashtags.
- Under 600 characters in total.
Return ONLY the caption text, nothing else.`;

  try {
    let t = (await generate(ask)).trim();
    t = t.replace(/^```\w*\n?|\n?```$/g, "").replace(/^caption:\s*/i, "").replace(/^"([\s\S]*)"$/, "$1").trim();
    if (!t) throw new Error("empty caption");
    return NextResponse.json({ caption: t.slice(0, 2200) });
  } catch (e) {
    console.error("caption error", e?.message);
    return NextResponse.json({ error: "Could not write a caption right now. Try again, or write your own." }, { status: 502 });
  }
}
