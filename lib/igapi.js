import { GRAPH } from "./instagram";

// Small Graph API helper. Errors carry Meta's own message so the page can show what went wrong.
export async function graph(path, token, params = {}, method = "GET") {
  const u = new URL(GRAPH + path);
  const body = new URLSearchParams();
  const target = method === "GET" ? u.searchParams : body;
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) target.set(k, String(v));
  target.set("access_token", token);
  const r = await fetch(u, method === "GET" ? { cache: "no-store" } : { method, body, cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const e = new Error(j.error?.error_user_msg || j.error?.message || `Instagram error ${r.status}`);
    e.code = j.error?.code; e.status = r.status;
    throw e;
  }
  return j;
}

// Reel numbers. Meta renames metrics now and then ("plays" became "views"), and one refused
// metric fails the whole call, so try a full set first and smaller safe sets after it.
const SETS = [
  ["views", "reach", "likes", "comments", "shares", "saved", "total_interactions"],
  ["views", "reach", "likes", "comments", "shares", "saved"],
  ["reach", "shares", "saved"],
];
export async function reelInsights(id, token) {
  for (const metrics of SETS) {
    try {
      const j = await graph(`/${id}/insights`, token, { metric: metrics.join(",") });
      const out = {};
      for (const m of j.data || []) out[m.name] = m.values?.[0]?.value ?? m.total_value?.value ?? null;
      return out;
    } catch (e) {
      if (e.code === 190 || e.status === 401) return null; // bad or expired token: retrying will not help
    }
  }
  return null;
}

// How long people watched a Reel (milliseconds). Kept apart from the other numbers so a refused metric does not hide them.
export async function reelWatch(id, token) {
  try {
    const j = await graph(`/${id}/insights`, token, { metric: "ig_reels_avg_watch_time,ig_reels_video_view_total_time" });
    const out = {};
    for (const m of j.data || []) out[m.name] = m.values?.[0]?.value ?? m.total_value?.value ?? null;
    return { avgMs: out.ig_reels_avg_watch_time ?? null, totalMs: out.ig_reels_video_view_total_time ?? null };
  } catch { return null; }
}
