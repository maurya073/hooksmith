export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { loadConn } from "@/lib/igstore";
import { graph } from "@/lib/igapi";
import { mode, admin, BUCKET, validName, filePath } from "@/lib/storage";
import { whoAmI } from "@/lib/who";

// Posting a Reel takes three calls (instagram_content_publish):
//   POST { name, caption }  -> Instagram starts downloading the video; returns a container id
//   GET  ?container=ID      -> IN_PROGRESS until Instagram has processed it, then FINISHED
//   POST { container }      -> publishes it; returns the Reel's link
// The page drives the waiting, so no single request runs long on Vercel.

const isId = s => /^\d{5,30}$/.test(String(s || ""));

export async function POST(req) {
  const { conn } = await loadConn(req);
  if (!conn) return NextResponse.json({ error: "Connect Instagram first." }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  try {
    if (b.container) {
      if (!isId(b.container)) return NextResponse.json({ error: "Bad request." }, { status: 400 });
      const p = await graph(`/${conn.id}/media_publish`, conn.token, { creation_id: b.container }, "POST");
      let link = null;
      try { link = (await graph(`/${p.id}`, conn.token, { fields: "permalink" })).permalink || null; } catch {}
      return NextResponse.json({ ok: true, id: p.id, link });
    }
    const name = String(b.name || "");
    if (!validName(name) || !name.endsWith(".mp4")) return NextResponse.json({ error: "Pick an MP4 video from Your footage." }, { status: 400 });
    if (mode() !== "supabase") return NextResponse.json({ error: "Posting needs Supabase storage, so Instagram can download the video." }, { status: 503 });
    const caption = String(b.caption || "").slice(0, 2200);
    // A signed link that lasts 1 hour: long enough for Instagram to fetch the file, then it expires.
    const { data, error } = await admin().storage.from(BUCKET).createSignedUrl(filePath(await whoAmI(), name), 3600);
    if (error || !data?.signedUrl) throw new Error("Could not find that video in storage.");
    const c = await graph(`/${conn.id}/media`, conn.token, { media_type: "REELS", video_url: data.signedUrl, caption, share_to_feed: "true" }, "POST");
    return NextResponse.json({ container: c.id });
  } catch (e) {
    console.error("publish error", e?.message);
    return NextResponse.json({ error: e.message || "Instagram refused the post." }, { status: 502 });
  }
}

export async function GET(req) {
  const { conn } = await loadConn(req);
  if (!conn) return NextResponse.json({ error: "Connect Instagram first." }, { status: 401 });
  const id = new URL(req.url).searchParams.get("container");
  if (!isId(id)) return NextResponse.json({ error: "Bad request." }, { status: 400 });
  try {
    const s = await graph(`/${id}`, conn.token, { fields: "status_code,status" });
    return NextResponse.json({ status: s.status_code || "IN_PROGRESS", detail: s.status || null });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
