import { NextResponse } from "next/server";
import { search, hasStock, topicScore, cleanNeed } from "@/lib/stock";
import { generate, providers } from "@/lib/llm";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Picks the stock clip for every shot of a Reel at once, the way an editor would: search each line's
// picture, keep only on-topic clips, then one AI call reads every line (what is said and what should
// be seen) next to every clip's description and gives each line the clip that shows it best, with no
// clip used twice. Without AI (or if its answer doesn't fit), the best-ranked unused clip per line.

const clean = (v, n) => String(v ?? "").replace(/[\u0000-\u001f{}\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const query = v => clean(v, 40).replace(/[^\p{L}\p{N} -]/gu, " ").replace(/\s+/g, " ").trim();
const PER_LINE = 8;

export async function POST(req) {
  if (!hasStock()) return NextResponse.json({ error: "Stock footage needs a free PIXABAY_API_KEY or PEXELS_API_KEY." }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, 18).map(l => ({ say: clean(l?.say, 220), show: clean(l?.show, 160), query: query(l?.query), mood: String(l?.mood || "neutral") })).filter(l => l.say && l.query);
  if (!lines.length) return NextResponse.json({ error: "No shots to find clips for." }, { status: 400 });
  const need = cleanNeed(b.need), broad = query(b.broad);
  const score = need.length ? topicScore(need) : () => 1;

  // Every search at once (the same search only once), plus one broad search for the business.
  const qs = [...new Set([...lines.map(l => l.query), broad].filter(Boolean))];
  const found = Object.fromEntries(await Promise.all(qs.map(async q => [q, await search(q).catch(() => [])])));
  const extra = (found[broad] || []).filter(o => score(o) > 0);

  // Each line's candidates: on topic, best first, topped up from the broad search when its own search is thin.
  const pool = new Map();   // page -> clip
  const cands = lines.map(l => {
    const all = found[l.query] || [];
    const own = all.filter(o => score(o) > 0).sort((a, c) => score(c) - score(a) || c.portrait - a.portrait);
    // The search's own top 3 even when not tagged with the business: a line about the customer's life
    // ("kids shivering in blankets") needs that picture. The AI decides; real footage only (no cartoons).
    // Lines where the business is at work ("fix", "cta") always need an on-topic clip (no glassblower for a heat gun).
    const literal = ["problem", "neutral"].includes(l.mood) ? all.slice(0, 3).filter(o => !own.includes(o)) : [];
    const list = [...own.slice(0, 5), ...literal, ...extra.filter(o => !own.some(x => x.page === o.page))].slice(0, PER_LINE);
    for (const o of list) pool.set(o.page, o);
    return list.map(o => o.page);
  });
  if (!pool.size) return NextResponse.json({ error: "No stock footage was found for this idea." }, { status: 404 });

  const ids = [...pool.keys()];   // clip number k+1 is ids[k]
  const num = page => ids.indexOf(page) + 1;

  // Without AI: walk the lines in order, each taking its best clip that isn't used yet.
  const greedy = () => {
    const used = new Set();
    return cands.map(list => {
      const p = list.find(x => !used.has(x)) || list[0] || null;
      if (p) used.add(p);
      return p;
    });
  };

  let picks = null, byAi = false;
  if (providers().length && ids.length > 1) {
    const ask = `You are the editor of a faceless Instagram Reel made from stock footage. For each line of the voiceover, pick the stock clip that shows it best.
Lines (SAY = the voiceover, SHOW = what the picture should show) and the clips you may use for each:
${lines.map((l, k) => `Line ${k + 1}. SAY: ${l.say}${l.show ? `\n   SHOW: ${l.show}` : ""}\n   Clips: ${cands[k].map(num).join(", ") || "none"}`).join("\n")}

Clips (number: what it shows):
${ids.map((p, k) => `${k + 1}: ${pool.get(p).tags.slice(0, 140)}`).join("\n")}

Rules:
- Pick from that line's own clip numbers. The clip must show the moment of the line as literally as possible (the action, the object, the place). A person working beats an empty object; the right object beats a generic person.
- Prefer clips from the world of this business${need.length ? ` (${need.slice(0, 6).join(", ")})` : ""}. A clip from outside it only when the line is about the customer's own life and the clip shows exactly that.
- Never use the same clip for two lines, unless a line has no other clip that fits at all.
- Neighbouring lines should look different (another place, another distance, another person).
Return ONLY JSON: {"picks":[clip number for line 1, clip number for line 2, ...]} with exactly ${lines.length} numbers.`;
    const read = t => {
      const j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
      const p = Array.isArray(j.picks) ? j.picks.map(n => ids[Number(n) - 1] || null) : [];
      if (p.length !== lines.length) throw new Error(`${p.length} picks for ${lines.length} lines`);
      // A clip from another line's list is fine (it is on topic); an unknown number falls back below.
      return p;
    };
    try { picks = read(await generate(ask, { check: read, budget: 40000 })); byAi = true; }
    catch (e) { console.error("reel clips: AI pick failed", e?.message); }
  }
  const fall = greedy();
  picks = (picks || fall).map((p, k) => p || fall[k]);

  return NextResponse.json({
    picks: picks.map(p => {
      const o = p && pool.get(p);
      return o ? { link: o.link, page: o.page, source: o.source, credit: o.credit, tags: o.tags.slice(0, 80) } : null;
    }),
    ai: byAi,
  });
}
