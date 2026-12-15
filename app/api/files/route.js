import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { mode, admin, ensureBucket, BUCKET, localDir, validName, ownerKey, filePath } from "@/lib/storage";
import { whoAmI } from "@/lib/who";

// Always run on request: never serve a file list or storage status baked in at build time.
export const dynamic = "force-dynamic";

const kindOf = n => (n.endsWith(".mp3") ? "audio" : "video");
const label = n => n.replace(/^\d+-/, "").replace(/\.(mp4|mp3)$/, "").replace(/-/g, " ");

export async function GET() {
  const m = mode();
  const who = await whoAmI();
  if (m === "none") return NextResponse.json({ files: [], storage: "none" });
  try {
    if (m === "local") {
      const dir = path.join(localDir(), ownerKey(who)); fs.mkdirSync(dir, { recursive: true });
      const files = fs.readdirSync(dir).filter(validName).map(n => {
        const st = fs.statSync(path.join(dir, n));
        return { name: n, title: label(n), kind: kindOf(n), size: st.size, createdAt: st.mtime.toISOString(), url: `/api/files/local?name=${encodeURIComponent(n)}` };
      }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return NextResponse.json({ files, storage: "local" });
    }
    const sb = admin();
    await ensureBucket(sb);
    const { data, error } = await sb.storage.from(BUCKET).list(`files/${ownerKey(who)}`, { limit: 100, sortBy: { column: "created_at", order: "desc" } });
    if (error) throw error;
    const rows = (data || []).filter(f => validName(f.name));
    const { data: urls } = rows.length ? await sb.storage.from(BUCKET).createSignedUrls(rows.map(f => filePath(who, f.name)), 3600) : { data: [] };
    const files = rows.map((f, i) => ({ name: f.name, title: label(f.name), kind: kindOf(f.name), size: f.metadata?.size || 0, createdAt: f.created_at, url: urls?.[i]?.signedUrl || null }));
    return NextResponse.json({ files, storage: "supabase" });
  } catch (e) {
    console.error("list error", e?.message);
    return NextResponse.json({ error: "Could not load your files." }, { status: 502 });
  }
}

export async function DELETE(req) {
  const name = new URL(req.url).searchParams.get("name");
  if (!validName(name)) return NextResponse.json({ error: "Bad file name" }, { status: 400 });
  const m = mode();
  const who = await whoAmI();
  try {
    if (m === "local") fs.rmSync(path.join(localDir(), ownerKey(who), name), { force: true });
    else if (m === "supabase") { const { error } = await admin().storage.from(BUCKET).remove([filePath(who, name)]); if (error) throw error; }
    else return NextResponse.json({ error: "Storage is not set up." }, { status: 503 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("delete error", e?.message);
    return NextResponse.json({ error: "Could not delete the file." }, { status: 502 });
  }
}
