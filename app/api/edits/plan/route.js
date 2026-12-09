import { NextResponse } from "next/server";
import { provider, hasKey, generate } from "@/lib/llm";
import { sanitize, describe, fromKeywords, defaults, COLORS, CAPTION_STYLES } from "@/lib/recipe";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Turns a plain-words edit request into a recipe from the fixed menu in lib/recipe.js.
// The AI never writes FFmpeg commands: it can only fill in the recipe's fields.
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const prompt = String(b.prompt || "").trim().slice(0, 800);
  if (prompt.length < 3) return NextResponse.json({ error: "Tell me what kind of edit you want." }, { status: 400 });
  const musicFiles = (Array.isArray(b.musicFiles) ? b.musicFiles : []).map(String).filter(n => /\.mp3$/.test(n)).slice(0, 30);
  const prev = b.prev ? sanitize(b.prev, musicFiles) : null;
  const duration = Number(b.duration) || null;
  const idea = b.idea && typeof b.idea === "object" ? { title: String(b.idea.title || "").slice(0, 120), textHook: String(b.idea.textHook || "").slice(0, 120) } : null;

  if (!hasKey(provider())) {
    const { recipe, notes } = fromKeywords(prompt, musicFiles, prev);
    let r = recipe;
    if (idea?.textHook && !r.hook && /\b(hook|text|title|headline)\b/i.test(prompt)) r = sanitize({ ...r, hook: { text: idea.textHook, seconds: 3, position: "top" } }, musicFiles);
    if (!r.hook && /\bhook\b/i.test(prompt)) notes.push('For hook text, put the words in quotes, like "3 mistakes every café makes", or pick a script idea.');
    return NextResponse.json({ recipe: r, steps: describe(r), notes, demo: true, captions: !!process.env.GROQ_API_KEY });
  }

  const menu = {
    trim: "{start: seconds, end: seconds or null} part of the clip to keep",
    maxLength: "seconds or null: cut the end so the video is no longer than this",
    removePauses: "true/false: cut silent gaps between sentences",
    aspect: '"9:16" | "1:1" | "original"',
    fit: '"crop" (fill the frame) | "blur" (whole picture on a blurred background)',
    captions: `{on: true/false, style: ${Object.keys(CAPTION_STYLES).map(s => `"${s}"`).join(" | ")}, position: "bottom" | "middle", size: "small" | "medium" | "large", color: ${Object.keys(COLORS).map(s => `"${s}"`).join(" | ")}}`,
    hook: '{text: at most 80 characters shown on screen, seconds: 1-10, position: "top" | "middle"} or null',
    music: `{file: one of ${JSON.stringify(musicFiles)}, volume: 0.05-1 (0.2 is background), duck: true/false (quieter while speaking)} or null`,
    loudness: "true/false: level the sound to Instagram loudness",
    speed: "0.5-2 (1 = normal)",
  };
  const ask = `You turn a video creator's edit request into an edit recipe. You can ONLY use these fields:
${JSON.stringify(menu, null, 1)}
Current recipe (change only what the request asks for; keep the rest): ${JSON.stringify(prev || defaults())}
Clip length: ${duration ? duration.toFixed(1) + " seconds" : "unknown"}.${idea ? `\nChosen script idea: "${idea.title}", on-screen hook: "${idea.textHook}". Use that hook text if the request asks for a hook or text without giving one.` : ""}
Request: """${prompt}"""
Rules: "captions" or "subtitles" means captions.on=true. "Reel", "TikTok", "Shorts" or "vertical" means aspect "9:16". Music must be one of the listed files; if they ask for music and none are listed, leave music null and say so in "unsupported". Anything you cannot do with these fields (for example zooms, transitions, stickers, B-roll, filters, removing "um"), list in "unsupported" in plain words.
Return ONLY JSON: {"recipe": {...all fields...}, "unsupported": [strings]}`;
  try {
    const out = await generate(ask);
    const s = out.indexOf("{"), e = out.lastIndexOf("}");
    const j = JSON.parse(out.slice(s, e + 1));
    const recipe = sanitize(j.recipe || j, musicFiles);
    const notes = (Array.isArray(j.unsupported) ? j.unsupported : []).map(x => String(x).slice(0, 160)).slice(0, 5);
    return NextResponse.json({ recipe, steps: describe(recipe), notes, captions: !!process.env.GROQ_API_KEY });
  } catch (e) {
    console.error("edit plan error", e?.message);
    const { recipe, notes } = fromKeywords(prompt, musicFiles, prev);
    return NextResponse.json({ recipe, steps: describe(recipe), notes: ["The AI did not answer, so I read your request with simple keyword rules.", ...notes], captions: !!process.env.GROQ_API_KEY });
  }
}
