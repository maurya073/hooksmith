export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { mode, admin, ensureBucket, BUCKET, validName, filePath } from "@/lib/storage";
import { whoAmI } from "@/lib/who";

// One-time move: footage uploaded before each account got its own folder sits in the bucket root.
// POST moves those files into the signed-in person's folder. Team accounts only. Remove this route once done.
export async function POST(req) {
  if (mode() !== "supabase") return NextResponse.json({ error: "Needs Supabase storage." }, { status: 503 });
  let email = "";
  try { const u = await currentUser(); email = (u?.primaryEmailAddress?.emailAddress || "").toLowerCase(); } catch {}
  if (!email.endsWith("@npventures.io")) return NextResponse.json({ error: "Team accounts only." }, { status: 403 });
  // ?to=team moves them into the shared team-password folder (what the team login sees and posts from).
  const who = new URL(req.url).searchParams.get("to") === "team" ? "team" : await whoAmI();
  const sb = admin();
  await ensureBucket(sb);
  const { data, error } = await sb.storage.from(BUCKET).list("", { limit: 200 });
  if (error) return NextResponse.json({ error: error.message }, { status: 502 });
  const moved = [], failed = [];
  for (const f of data || []) {
    if (!validName(f.name)) continue;
    const { error: e } = await sb.storage.from(BUCKET).move(f.name, filePath(who, f.name));
    (e ? failed : moved).push(f.name);
  }
  return NextResponse.json({ moved: moved.length, failed: failed.length, files: moved });
}
