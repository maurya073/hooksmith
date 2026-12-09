export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Free stock B-roll from Pexels (pexels.com/api, free key). Returns one small MP4 clip.
// The clip is passed through this server because the browser editor needs the raw bytes.
const MAX = 4 * 1024 * 1024; // hosting limit for one response

const err = (error, status) => Response.json({ error }, { status });

export async function POST(req) {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return err("Stock B-roll needs a free PEXELS_API_KEY in the settings (pexels.com/api).", 503);
  const b = await req.json().catch(() => ({}));
  const query = String(b.query || "").replace(/[^\p{L}\p{N} -]/gu, " ").trim().slice(0, 40);
  if (!query) return err("No search words.", 400);
  const orientation = b.orientation === "landscape" ? "landscape" : b.orientation === "square" ? "square" : "portrait";
  const r = await fetch(`https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&orientation=${orientation}&size=small&per_page=8`, { headers: { Authorization: key } });
  if (r.status === 401 || r.status === 403) return err("The Pexels key was not accepted.", 401);
  if (r.status === 429) return err("The free stock-video limit is used up for now.", 429);
  if (!r.ok) return err("Could not search stock videos.", 502);
  const videos = (await r.json()).videos || [];
  // Smallest decent file of each video: at least 360 px wide, short ones first.
  const options = videos
    .filter(v => v.duration >= 2 && v.duration <= 40)
    .flatMap(v => (v.video_files || [])
      .filter(f => f.file_type === "video/mp4" && Math.min(f.width || 0, f.height || 0) >= 360 && Math.max(f.width || 0, f.height || 0) <= 1280)
      .sort((a, c) => a.width * a.height - c.width * c.height).slice(0, 1)
      .map(f => ({ link: f.link, credit: v.user?.name || "Pexels", page: v.url, dur: v.duration })))
    .sort((a, c) => a.dur - c.dur);
  for (const o of options.slice(0, 4)) {
    const f = await fetch(o.link).catch(() => null);
    if (!f?.ok) continue;
    const buf = Buffer.from(await f.arrayBuffer());
    if (buf.length > MAX) continue;
    return new Response(buf, { headers: { "Content-Type": "video/mp4", "Cache-Control": "no-store", "X-Credit": encodeURIComponent(o.credit), "X-Page": o.page } });
  }
  return err(`No small stock clip found for “${query}”.`, 404);
}
