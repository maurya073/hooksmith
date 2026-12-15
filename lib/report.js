import { graph, reelInsights } from "./igapi";
import { provider, hasKey, generate } from "./llm";

const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Reads up to ~50 recent posts, scores them by views (or likes + comments when views are hidden),
// finds the best days and times in the person's own time zone, and asks the AI to describe what works.
export async function buildReport(conn, tzOffsetMin = 0) {
  let url = `/${conn.id}/media`, params = { fields: "id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count", limit: 25 };
  const media = [];
  for (let page = 0; page < 2; page++) {
    const j = await graph(url, conn.token, params);
    media.push(...(j.data || []));
    if (!j.paging?.next) break;
    const next = new URL(j.paging.next); url = next.pathname.replace(/^\/v[\d.]+/, ""); params = Object.fromEntries(next.searchParams); delete params.access_token;
  }
  const reels = media.filter(m => m.media_product_type === "REELS" || m.media_type === "VIDEO").slice(0, 30);
  // Real views only for the newest 12 Reels (one call each), the rest are scored by likes and comments.
  const withViews = await Promise.all(reels.map(async (m, i) => {
    const ins = i < 12 ? await reelInsights(m.id, conn.token) : null;
    const views = ins?.views ?? null;
    const score = views ?? ((m.like_count || 0) + 3 * (m.comments_count || 0));
    return { id: m.id, caption: (m.caption || "").replace(/\s+/g, " ").slice(0, 220), link: m.permalink, date: m.timestamp, views, likes: m.like_count ?? null, comments: m.comments_count ?? null, score };
  }));
  if (withViews.length < 3) return { ok: false, message: "Not enough Reels to read yet. Post a few Reels first and try again." };

  const local = t => new Date(new Date(t).getTime() - tzOffsetMin * 60000); // tzOffsetMin = Date.getTimezoneOffset()
  const byDay = {}, bySlot = {};
  withViews.forEach(r => {
    const d = local(r.date); const dow = d.getUTCDay(), h = d.getUTCHours();
    (byDay[dow] = byDay[dow] || []).push(r.score);
    const band = h < 9 ? "early morning" : h < 12 ? "morning" : h < 15 ? "lunchtime" : h < 18 ? "afternoon" : h < 21 ? "evening" : "late night";
    (bySlot[band] = bySlot[band] || []).push(r.score);
  });
  const bestDays = Object.entries(byDay).filter(([, v]) => v.length >= 2).map(([k, v]) => ({ day: DAYS[k], dow: +k, median: med(v), n: v.length })).sort((a, b) => b.median - a.median).slice(0, 3);
  const bestBands = Object.entries(bySlot).filter(([, v]) => v.length >= 2).map(([k, v]) => ({ band: k, median: med(v), n: v.length })).sort((a, b) => b.median - a.median).slice(0, 2);
  const ranked = [...withViews].sort((a, b) => b.score - a.score);
  const top = ranked.slice(0, 5), bottom = ranked.slice(-5).reverse();

  let summary = "";
  const p = provider();
  if (hasKey(p) && withViews.length >= 6) {
    const lines = r => r.map(x => `- (${x.views ?? x.likes ?? "?"} ${x.views != null ? "views" : "likes"}) ${x.caption}`).join("\n");
    try {
      summary = (await generate(`You analyse an Instagram account's recent Reels for a small business owner. Best-performing captions:\n${lines(top)}\n\nWeakest captions:\n${lines(bottom)}\n\nIn plain words, in at most 90 words, say: what topics and hook styles the best ones share, what the weak ones do differently, and two things to do more of. Do not invent numbers. Do not mention anything not visible in the captions.`)).trim().slice(0, 900);
    } catch { summary = ""; }
  }
  return {
    ok: true, username: conn.username, at: new Date().toISOString(), count: withViews.length,
    usedViews: withViews.filter(r => r.views != null).length,
    bestDays, bestBands, summary,
    top: top.map(({ caption, link, views, likes, comments }) => ({ caption, link, views, likes, comments })),
    bottom: bottom.map(({ caption, link, views, likes, comments }) => ({ caption, link, views, likes, comments })),
  };
}
