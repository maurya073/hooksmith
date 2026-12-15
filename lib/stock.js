// Free stock footage: Pixabay (pixabay.com/api/docs) and Pexels (pexels.com/api), each with a free key.
// Server only (the keys stay here). Every clip comes back with a plain-words description ("tags") of
// what it shows, so a Reel can check it is on topic and an AI can pick the clip that fits a line best.

export const MAX = 4 * 1024 * 1024;   // hosting limit for one response
export const HOSTS = ["cdn.pixabay.com", "videos.pexels.com", "player.vimeo.com"];   // where the clip files live

const fail = (msg, status) => Object.assign(new Error(msg), { status });

export async function pixabay(key, query, perPage = 20) {
  // Only real filmed footage (no cartoons or AI animations), so the clips match a real business.
  const r = await fetch(`https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}&video_type=film&safesearch=true&per_page=${perPage}`);
  if (r.status === 400 || r.status === 401 || r.status === 403) throw fail("The Pixabay key was not accepted.", 401);
  if (r.status === 429) throw fail("The free stock-video limit is used up for now.", 429);
  if (!r.ok) throw fail("Could not search stock videos.", 502);
  const hits = (await r.json()).hits || [];
  return hits
    .filter(h => h.duration >= 2 && h.duration <= 40)
    .map(h => {
      const sizes = ["small", "tiny", "medium"].map(k => h.videos?.[k]).filter(f => f?.url && (!f.size || f.size <= MAX) && Math.min(f.width, f.height) >= 360);
      return sizes[0] ? { link: sizes[0].url, credit: h.user || "Pixabay", page: h.pageURL, dur: h.duration, source: "Pixabay", tags: String(h.tags || "").toLowerCase(), portrait: sizes[0].height > sizes[0].width } : null;
    })
    .filter(Boolean);
}

export async function pexels(key, query, orientation = "portrait", perPage = 15) {
  const r = await fetch(`https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&orientation=${orientation}&size=small&per_page=${perPage}`, { headers: { Authorization: key } });
  if (r.status === 401 || r.status === 403) throw fail("The Pexels key was not accepted.", 401);
  if (r.status === 429) throw fail("The free stock-video limit is used up for now.", 429);
  if (!r.ok) throw fail("Could not search stock videos.", 502);
  return ((await r.json()).videos || [])
    .filter(v => v.duration >= 2 && v.duration <= 40)
    .flatMap(v => (v.video_files || [])
      .filter(f => f.file_type === "video/mp4" && Math.min(f.width || 0, f.height || 0) >= 360 && Math.max(f.width || 0, f.height || 0) <= 1280)
      .sort((a, c) => a.width * a.height - c.width * c.height).slice(0, 1)
      // Pexels has no tags, but its page address describes the clip: /video/a-plumber-fixing-a-sink-123/
      .map(f => ({ link: f.link, credit: v.user?.name || "Pexels", page: v.url, dur: v.duration, source: "Pexels", tags: String(v.url || "").toLowerCase().replace(/^.*\/video\//, "").replace(/[^a-z]+/g, " ").trim(), portrait: f.height > f.width })));
}

// Both sites when both keys are set (Pexels first: more vertical clips), else whichever has a key.
export async function search(query, { orientation = "portrait", perPage } = {}) {
  const pix = process.env.PIXABAY_API_KEY, pex = process.env.PEXELS_API_KEY;
  const jobs = [pex && pexels(pex, query, orientation, perPage), pix && pixabay(pix, query, perPage)].filter(Boolean);
  const got = await Promise.allSettled(jobs);
  const ok = got.filter(g => g.status === "fulfilled").flatMap(g => g.value);
  if (!ok.length && got.some(g => g.status === "rejected")) throw got.find(g => g.status === "rejected").reason;
  return ok;
}
export const hasStock = () => !!(process.env.PIXABAY_API_KEY || process.env.PEXELS_API_KEY);

// How many of the business words a clip's description has, counted at the start of a word
// ("plumb" matches "plumbing"; "cat" must not match "education").
export function topicScore(need) {
  const starts = need.map(w => new RegExp("(^|[^\\p{L}])" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "u"));
  return o => starts.filter(re => re.test(o.tags)).length;
}
export const cleanNeed = need => (Array.isArray(need) ? need : []).slice(0, 16).map(w => String(w).toLowerCase().trim()).filter(w => w.length > 2);
