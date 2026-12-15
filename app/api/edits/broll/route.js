import { MAX, HOSTS, search, pixabay, pexels, hasStock, topicScore, cleanNeed } from "@/lib/stock";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Free stock B-roll (Pixabay and/or Pexels, see lib/stock.js).
// The clip is passed through this server because the browser editor needs the raw bytes.
const NEED = "Stock B-roll needs a free PIXABAY_API_KEY or PEXELS_API_KEY in the settings.";

const err = (error, status) => Response.json({ error }, { status });

async function pass(o) {
  const f = await fetch(o.link).catch(() => null);
  if (!f?.ok) return null;
  const buf = Buffer.from(await f.arrayBuffer());
  if (buf.length > MAX) return null;
  return new Response(buf, { headers: { "Content-Type": "video/mp4", "Cache-Control": "no-store", "X-Source": o.source || "", "X-Credit": encodeURIComponent(o.credit || ""), "X-Page": o.page || "" } });
}

export async function POST(req) {
  if (!hasStock()) return err(NEED, 503);
  const b = await req.json().catch(() => ({}));

  // A Reel whose clips were already picked (by /api/reels/clips) asks for that exact file.
  if (b.link) {
    let u; try { u = new URL(String(b.link)); } catch { return err("Bad clip address.", 400); }
    if (u.protocol !== "https:" || !HOSTS.includes(u.hostname)) return err("Clips only come from the stock sites.", 400);
    return (await pass({ link: u.href, page: String(b.page || "").slice(0, 300), source: String(b.source || "").slice(0, 20), credit: String(b.credit || "").slice(0, 80) })) || err("Could not download that clip.", 502);
  }

  const query = String(b.query || "").replace(/[^\p{L}\p{N} -]/gu, " ").trim().slice(0, 40);
  if (!query) return err("No search words.", 400);
  const orientation = b.orientation === "landscape" ? "landscape" : b.orientation === "square" ? "square" : "portrait";
  let options;
  try {
    // The footage editor's B-roll: one site (Pixabay when it has a key, as before). Reels: both.
    const pix = process.env.PIXABAY_API_KEY, pex = process.env.PEXELS_API_KEY;
    options = b.best ? await search(query, { orientation }) : pix ? await pixabay(pix, query) : await pexels(pex, query, orientation);
  } catch (e) { return err(e.message, e.status || 502); }
  // Reels want the best match (the stock site's own order); the editor's B-roll wants the shortest clip.
  if (!b.best) options.sort((a, c) => a.dur - c.dur);
  // A Reel sends its business words (e.g. hair, salon, barber): a clip must be tagged with one of them,
  // or it is off-topic (a waterfall for "spraying water", a sunset for "morning rush").
  const need = cleanNeed(b.need);
  if (need.length) {
    const score = topicScore(need);
    options = options.filter(o => score(o) > 0).sort((a, c) => score(c) - score(a));   // stable: keeps the site's order within a score
    if (!options.length) return err(`No on-topic stock clip for “${query}”.`, 404);
  }
  // A Reel sends the clips it already uses, so each shot gets a different one, but only from the search's
  // best 6 (or any that passed the tag check): past that, stock sites return off-topic clips, and a repeated good clip beats a wrong one.
  const avoid = new Set((Array.isArray(b.avoid) ? b.avoid : []).slice(0, 40).map(String));
  const fresh = (need.length ? options : options.slice(0, 6)).filter(o => !avoid.has(o.page));
  if (fresh.length) options = [...fresh, ...options.filter(o => !fresh.includes(o))];
  else if (need.length && avoid.size) return err(`Every on-topic clip for “${query}” is used already.`, 404);   // the Reel then tries a broader search
  for (const o of options.slice(0, 4)) {
    const r = await pass(o);
    if (r) return r;
  }
  return err(`No small stock clip found for “${query}”.`, 404);
}
