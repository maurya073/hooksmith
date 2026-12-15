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

const JOIN = new Set(["and", "but", "or", "so", "with", "to", "who", "which", "that", "after", "before", "because", "when", "while", "from", "for", "in", "on", "at"]);
// Splits a scene's words into cuts of about 8 words, ending at a comma or full stop when one is near.
function chunks(text) {
  const w = text.split(" ").filter(Boolean), out = [];
  let cur = [];
  const stop = x => /[,.!?;:—]$/.test(x || "");
  w.forEach((x, k) => {
    cur.push(x);
    // Cut at a pause; at 9 words cut anyway, unless a pause is at most 4 words away (no "inventory | mess" cuts).
    const near = !stop(x) && cur.length < 13 && [1, 2, 3, 4].some(d => stop(w[k + d]));
    if (cur.length >= 5 && stop(x)) { out.push(cur.join(" ")); cur = []; }
    else if (cur.length >= 9 && !near) {
      // A forced cut goes before a joining word when there is one ("vendors struggle | with inventory mess").
      const j = cur.findLastIndex((y, i) => i >= 4 && JOIN.has(y.toLowerCase()));
      if (j > 0) { out.push(cur.slice(0, j).join(" ")); cur = cur.slice(j); } else { out.push(cur.join(" ")); cur = []; }
    }
  });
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
  // The voiceover is the idea's SAY text word for word, cut here into lines of about 5 to 9 words at natural pauses,
  // so the Reel says exactly what the card shows. The AI only plans the picture for each line, from that scene's SHOW.
  const base = scenes.flatMap((s, k) => chunks(s.say).map(say => ({ say, scene: k })));
  const fall = simple(idea, kind).lines;

  const ask = `You are a short-form video editor making a faceless Instagram Reel from stock footage for a small business${kind ? ` (${kind})` : ""}.
The scenes (SHOW = what the picture should show during that scene):
${scenes.map((s, k) => `Scene ${k + 1} SHOW: ${s.show}`).join("\n")}

The voiceover is already cut into ${base.length} lines. Do NOT change, merge, split or reorder them:
${base.map((l, n) => `${n + 1}. [scene ${l.scene + 1}] ${l.say}`).join("\n")}

For EACH line, in the same order, write:
- "show": what the picture shows during this line, 5 to 12 words, taken from the SHOW of its scene
  (split that scene's SHOW across its lines in order: the scene's first line gets its first moment, and so on).
- "query": 2 to 4 plain English words to search a stock-video site for a clip of exactly that "show" moment
  (the action and the object, e.g. "heat gun frozen pipe", "plumber fixing sink", not a mood).
  Every query must show the real world of THIS business${kind ? ` (${kind})` : ""}: its place, its staff at work, its customers, its products.
  Never read figures of speech literally: show the business moment the line is about.
  Concrete and visual only. Never brand names, text on screen, abstract ideas, animals or sports unless the business is about them.
  Neighbouring lines need different queries so the picture changes.
- "emoji": ONE emoji, the main thing in the picture; "prop": ONE other emoji that acts on it (a tool for a fix, what goes wrong for a problem);
  "word": the line's ONE key word to show huge behind the picture, at most 10 letters;
  "mood": "problem", "fix", "cta" (only the last line or two, asking the viewer to act) or "neutral". These describe THAT line's own words.
Also "emphasis": up to 6 single words from the voiceover that matter most, and "cta": a 2 to 4 word call to action for the end screen.
Return ONLY JSON with exactly ${base.length} lines: {"lines":[{"n":1,"show":"...","query":"...","emoji":"...","prop":"...","word":"...","mood":"..."}],"emphasis":["..."],"cta":"..."}`;

  // The words always come from the script; the AI's answer only fills in the pictures. A line it missed keeps the plain plan's picture.
  const read = t => {
    const j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
    const MOODS = ["problem", "fix", "cta", "neutral"];
    const got = Array.isArray(j.lines) ? j.lines : [];
    const lines = base.map((b, n) => {
      const l = got.find(x => Number(x?.n) === n + 1) || got[n] || {};
      const q = query(l.query);
      return q ? {
        say: b.say, show: clean(l.show, 160) || fall[n].show, query: q,
        emoji: firstEmoji(l.emoji), prop: firstEmoji(l.prop), word: clean(l.word, 12).replace(/[^\p{L}\p{N} %']/gu, ""),
        mood: MOODS.includes(l.mood) ? l.mood : "neutral",
      } : { ...fall[n], say: b.say };
    });
    const filled = lines.filter((l, n) => got[n] && query(got.find(x => Number(x?.n) === n + 1)?.query || got[n]?.query)).length;
    if (filled < Math.ceil(base.length * 0.7)) throw new Error(`answer did not fit (${filled} of ${base.length} lines planned)`);
    return { j, lines };
  };
  try {
    const { j, lines } = read(await generate(ask, { check: read }));
    return NextResponse.json({
      lines,
      emphasis: (Array.isArray(j.emphasis) ? j.emphasis : []).map(w => clean(w, 24)).filter(Boolean).slice(0, 6),
      cta: clean(j.cta, 30),
    });
  } catch (e) {
    console.error("reel plan error", e?.message);
  }
  return NextResponse.json(simple(idea, kind));
}
