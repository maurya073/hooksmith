export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Free stock B-roll. Uses Pixabay (pixabay.com/api/docs, free key) or Pexels (pexels.com/api) if a key is set.
// The clip is passed through this server because the browser editor needs the raw bytes.
const MAX = 4 * 1024 * 1024; // hosting limit for one response
const NEED = "Stock B-roll needs a free PIXABAY_API_KEY in the settings (pixabay.com/api/docs).";

const err = (error, status) => Response.json({ error }, { status });

async function pixabay(key, query) {
  const r = await fetch(`https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}&safesearch=true&per_page=10`);
  if (r.status === 400 || r.status === 401 || r.status === 403) throw Object.assign(new Error("The Pixabay key was not accepted."), { status: 401 });
  if (r.status === 429) throw Object.assign(new Error("The free stock-video limit is used up for now."), { status: 429 });
  if (!r.ok) throw Object.assign(new Error("Could not search stock videos."), { status: 502 });
  const hits = (await r.json()).hits || [];
  return hits
    .filter(h => h.duration >= 2 && h.duration <= 40)
    .map(h => {
      const sizes = ["small", "tiny", "medium"].map(k => h.videos?.[k]).filter(f => f?.url && (!f.size || f.size <= MAX) && Math.min(f.width, f.height) >= 360);
      return sizes[0] ? { link: sizes[0].url, credit: h.user || "Pixabay", page: h.pageURL, dur: h.duration, source: "Pixabay" } : null;
    })
    .filter(Boolean);
}

async function pexels(key, query, orientation) {
  const r = await fetch(`https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&orientation=${orientation}&size=small&per_page=8`, { headers: { Authorization: key } });
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error("The Pexels key was not accepted."), { status: 401 });
  if (r.status === 429) throw Object.assign(new Error("The free stock-video limit is used up for now."), { status: 429 });
  if (!r.ok) throw Object.assign(new Error("Could not search stock videos."), { status: 502 });
  return ((await r.json()).videos || [])
    .filter(v => v.duration >= 2 && v.duration <= 40)
    .flatMap(v => (v.video_files || [])
      .filter(f => f.file_type === "video/mp4" && Math.min(f.width || 0, f.height || 0) >= 360 && Math.max(f.width || 0, f.height || 0) <= 1280)
      .sort((a, c) => a.width * a.height - c.width * c.height).slice(0, 1)
      .map(f => ({ link: f.link, credit: v.user?.name || "Pexels", page: v.url, dur: v.duration, source: "Pexels" })));
}

export async function POST(req) {
  const pix = process.env.PIXABAY_API_KEY, pex = process.env.PEXELS_API_KEY;
  if (!pix && !pex) return err(NEED, 503);
  const b = await req.json().catch(() => ({}));
  const query = String(b.query || "").replace(/[^\p{L}\p{N} -]/gu, " ").trim().slice(0, 40);
  if (!query) return err("No search words.", 400);
  const orientation = b.orientation === "landscape" ? "landscape" : b.orientation === "square" ? "square" : "portrait";
  let options;
  try { options = pix ? await pixabay(pix, query) : await pexels(pex, query, orientation); }
  catch (e) { return err(e.message, e.status || 502); }
  options.sort((a, c) => a.dur - c.dur);
  for (const o of options.slice(0, 4)) {
    const f = await fetch(o.link).catch(() => null);
    if (!f?.ok) continue;
    const buf = Buffer.from(await f.arrayBuffer());
    if (buf.length > MAX) continue;
    return new Response(buf, { headers: { "Content-Type": "video/mp4", "Cache-Control": "no-store", "X-Source": o.source, "X-Credit": encodeURIComponent(o.credit), "X-Page": o.page } });
  }
  return err(`No small stock clip found for “${query}”.`, 404);
}
