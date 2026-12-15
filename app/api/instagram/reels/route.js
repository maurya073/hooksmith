export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { loadConn } from "@/lib/igstore";
import { graph, reelInsights, reelWatch } from "@/lib/igapi";

// The connected account's latest Reels with their numbers (instagram_basic + instagram_manage_insights).
export async function GET(req) {
  const { conn } = await loadConn(req);
  if (!conn) return NextResponse.json({ error: "Connect Instagram first." }, { status: 401 });
  try {
    const j = await graph(`/${conn.id}/media`, conn.token, {
      fields: "id,caption,media_type,media_product_type,thumbnail_url,media_url,permalink,timestamp,like_count,comments_count",
      limit: 24,
    });
    const reels = (j.data || []).filter(m => m.media_product_type === "REELS" || m.media_type === "VIDEO").slice(0, 12);
    const withNumbers = await Promise.all(reels.map(async m => ({
      id: m.id,
      caption: (m.caption || "").slice(0, 140),
      thumb: m.thumbnail_url || null,
      link: m.permalink,
      date: m.timestamp,
      likes: m.like_count ?? null,
      comments: m.comments_count ?? null,
      insights: await reelInsights(m.id, conn.token),
      watch: await reelWatch(m.id, conn.token),
    })));
    return NextResponse.json({ username: conn.username, reels: withNumbers });
  } catch (e) {
    console.error("reels error", e?.message);
    return NextResponse.json({ error: "Could not load your Reels: " + e.message }, { status: 502 });
  }
}
