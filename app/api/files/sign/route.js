import { NextResponse } from "next/server";
import { mode, admin, ensureBucket, BUCKET, MAX_MB, safeName, filePath } from "@/lib/storage";
import { whoAmI } from "@/lib/who";

// Always run on request: never serve a file list or storage status baked in at build time.
export const dynamic = "force-dynamic";

export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const s = safeName(String(b.name || ""));
  if (!s) return NextResponse.json({ error: "Only MP4 and MP3 files are allowed." }, { status: 400 });
  const size = Number(b.size || 0);
  if (!size || size > MAX_MB * 1024 * 1024)
    return NextResponse.json({ error: `Files must be under ${MAX_MB} MB.` }, { status: 400 });
  const m = mode();
  if (m === "none") return NextResponse.json({ error: "Storage is not set up. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY." }, { status: 503 });
  if (m === "local") return NextResponse.json({ mode: "local", name: s.name, uploadUrl: `/api/files/local?name=${encodeURIComponent(s.name)}` });
  try {
    const sb = admin();
    await ensureBucket(sb);
    const { data, error } = await sb.storage.from(BUCKET).createSignedUploadUrl(filePath(await whoAmI(), s.name));
    if (error) throw error;
    return NextResponse.json({ mode: "supabase", name: s.name, uploadUrl: data.signedUrl });
  } catch (e) {
    console.error("sign error", e?.message);
    return NextResponse.json({ error: "Could not start the upload. Check your Supabase settings." }, { status: 502 });
  }
}
