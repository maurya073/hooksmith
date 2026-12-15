import { NextResponse } from "next/server";
import { generate, providers } from "@/lib/llm";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const firstEmoji = v => [...String(v || "").matchAll(/\p{Extended_Pictographic}(\u{FE0F})?(\u{200D}\p{Extended_Pictographic}(\u{FE0F})?)*/gu)].map(m => m[0])[0] || "";
const clean = (v, n) => String(v ?? "").replace(/[\u0000-\u001f{}\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const query = v => clean(v, 40).replace(/[^\p{L}\p{N} -]/gu, " ").replace(/\s+/g, " ").trim();

// Every search must name the business (e.g. "hair", "salon"), or stock sites return anything (a meat counter
// for "show you how"). A search that names none of the business words gets the first one put in front.
const STOP = new Set(["or", "and", "the", "a", "an", "of", "for", "shop", "store", "services", "service", "business", "&"]);
const anchor = (q, kind) => {
  const words = String(kind || "").toLowerCase().split(/[^\p{L}]+/u).filter(w => w.length > 2 && !STOP.has(w));
  if (!words.length || words.some(w => q.toLowerCase().includes(w))) return q;
  return `${words[0]} ${q}`.split(" ").slice(0, 4).join(" ");
};

// Splits a scene's words into cuts of about 8 words, ending at a comma or full stop when one is near.
function chunks(text) {
  const w = text.split(" ").filter(Boolean), out = [];
  let cur = [];
  for (const x of w) {
    cur.push(x);
    if ((cur.length >= 5 && /[,.!?;:—]$/.test(x)) || cur.length >= 9) { out.push(cur.join(" ")); cur = []; }
  }
  if (cur.length) cur.length < 3 && out.length ? (out[out.length - 1] += " " + cur.join(" ")) : out.push(cur.join(" "));
  return out;
}

// Without AI (or when its answer didn't fit): a cut every 5 to 9 words, searched with the first words of what the scene shows.
function simple(idea, kind) {
  return {
    lines: idea.scenes.flatMap(s => chunks(clean(s.say, 300)).map(say => ({ say, show: clean(s.show, 160), query: anchor(query(s.show.split(/[,.;]/)[0].split(" ").slice(0, 4).join(" ")), kind), emoji: "", prop: "", word: "", mood: "neutral" }))),
    cta: "", emphasis: [],
  };
}

// Turns an idea's script into a shot list for a faceless Reel, the way an editor plans one:
// a new picture every 1.5 to 3.5 seconds while the voice keeps flowing, each with a stock-footage search.
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const i = b.idea || {};
  const scenes = (Array.isArray(i.scenes) ? i.scenes : []).slice(0, 8).map(s => ({ say: clean(s?.say, 300), show: clean(s?.show, 300) })).filter(s => s.say);
  if (!scenes.length) return NextResponse.json({ error: "This idea has no script." }, { status: 400 });
  const idea = { title: clean(i.title, 100), textHook: clean(i.textHook, 120), scenes };
  const kind = clean(b.kind, 60);
  if (!providers().length) return NextResponse.json(simple(idea, kind));
  // A Reel runs about 30 seconds (about 105 words at the AI voices' pace). Ideas written before that rule are often 20 words,
  // which makes a 7 second video, so a short script is grown into a full voiceover first.
  const words = s => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").split(" ").filter(Boolean).length;
  const want = words(scenes.map(s => s.say).join(" "));
  const grow = want < 80;

  const ask = `You are a short-form video editor making a faceless Instagram Reel from stock footage for a small business${kind ? ` (${kind})` : ""}.
The script, scene by scene (SAY = the voiceover, SHOW = what the picture should show):
${scenes.map((s, k) => `${k + 1}. SAY: ${s.say}\n   SHOW: ${s.show}`).join("\n")}

Make the shot list:
${grow ? `- The script is too short for a 30 second Reel. First rewrite it into ONE full voiceover of 100 to 110 words (count them before you answer: under 100 words is too short):
  keep its first sentence (the spoken hook) word for word, keep its meaning and end with its call to action,
  and fill the middle with the story (the customer's problem, what this business does about it, one or two concrete details of how).
  Talk like a person telling a friend: full flowing sentences with connecting words, not slogans.
  Never invent prices, discounts, numbers, awards or customer quotes.
- Then split` : `- Keep the voiceover words exactly as written, in the same order. Do not add or drop words.
- Split them`} into lines at natural pauses so each line is ONE CUT of about 1.5 to 3.5 seconds of speech (roughly 4 to 10 words). Usually ${grow ? "10 to 14" : "6 to 10"} lines in total.
- For each line write "show": what the picture shows during this line, 5 to 12 words, taken from the SHOW of the scene the line belongs to
  (split that SHOW across the scene's lines in order: the first line gets its first moment, and so on).
- For each line write "query": 2 to 4 plain English words to search a stock-video site for a clip of exactly that "show" moment
  (the action and the object, e.g. "heat gun frozen pipe", "plumber fixing sink", not a mood).
  Every query must show the real world of THIS business${kind ? ` (${kind})` : ""}: its place, its staff at work, its customers, its products, e.g. "hairdresser cutting hair", "salon client mirror", "barista pouring coffee".
  Never read figures of speech literally ("heart-stopping" is NOT a heart, "cutting corners" is NOT scissors): show the business moment the line is about.
  Concrete and visual only. Never brand names, text on screen, abstract ideas, animals or sports unless the business is about them.
- Neighbouring lines need different queries so the picture changes.
- For an animated version of the Reel, each line also gets:
  "emoji": ONE emoji, the main thing in the picture (the object or person of the moment, e.g. 🚰 🥶 🚿 💇 ☕ 📞),
  "prop": ONE other emoji that acts on it: for a fix, the tool or thing the business uses (🔧 🔥 ✂️ 🧽); for a problem, what keeps going wrong (💧 ❄️ 💸 ⏰); otherwise something that belongs with it,
  "word": the line's ONE key word to show huge behind the picture (e.g. FROZEN, 20 MIN, WARM), at most 10 letters,
  and "mood": "problem" (something goes wrong), "fix" (the business solves it), "cta" (the call to action) or "neutral".
  These four describe THAT line's own words, nothing earlier or later: "water stopped flowing" is a problem with 🚰 and 💧, "fired up a heat gun" is a fix with 🔥.
  "cta" is only for the last line or two, where the viewer is asked to act (call, book, visit, order).
- "emphasis": up to 6 single words from the voiceover that matter most (numbers, results, the offer).
- "cta": a 2 to 4 word call to action for the end screen that fits the last line, e.g. "Book your slot", "Visit us today".
Return ONLY JSON: {"lines":[{"say":"...","show":"...","query":"...","emoji":"...","prop":"...","word":"...","mood":"..."}],"emphasis":["..."],"cta":"..."}`;

  // The AI must keep the script (or, when growing it, reach about 30 seconds). An answer that doesn't fit
  // counts as a failed answer, so the next AI model is asked; if none fits, the plain plan.
  const read = t => {
    const j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
    const MOODS = ["problem", "fix", "cta", "neutral"];
    const lines = (Array.isArray(j.lines) ? j.lines : []).map(l => ({
      say: clean(l?.say, 220), show: clean(l?.show, 160), query: query(l?.query),
      emoji: firstEmoji(l?.emoji), prop: firstEmoji(l?.prop), word: clean(l?.word, 12).replace(/[^\p{L}\p{N} %']/gu, ""),
      mood: MOODS.includes(l?.mood) ? l.mood : "neutral",
    })).filter(l => l.say && l.query).slice(0, 18);
    const got = words(lines.map(l => l.say).join(" "));
    const ok = grow ? got >= Math.max(75, want + 5) && got <= 130 : got >= want * 0.85 && got <= want * 1.2;   // a grown script near 30 s; the end card fills the rest
    if (lines.length < 2 || !ok) throw new Error(`answer did not fit (${got} words for ${want}, ${lines.length} lines)`);
    return { j, lines };
  };
  try {
    const { j, lines } = read(await generate(ask, { check: read }));
    return NextResponse.json({
      lines,   // no business word forced in: the searches are concrete moments now, and /api/reels/clips checks the topic
      emphasis: (Array.isArray(j.emphasis) ? j.emphasis : []).map(w => clean(w, 24)).filter(Boolean).slice(0, 6),
      cta: clean(j.cta, 30),
    });
  } catch (e) {
    console.error("reel plan error", e?.message);
  }
  return NextResponse.json(simple(idea, kind));
}
