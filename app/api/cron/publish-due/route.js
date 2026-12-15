export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { NextResponse } from "next/server";
import crypto from "crypto";
import { runDue } from "@/lib/schedule";

// Called every few minutes by the GitHub workflow (and once a day by Vercel as a backup).
// Locked with CRON_SECRET: without the right secret nothing happens.
function ok(req) {
  const s = process.env.CRON_SECRET;
  if (!s) return false;
  const h = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const a = crypto.createHash("sha256").update(h).digest(), b = crypto.createHash("sha256").update(s).digest();
  return crypto.timingSafeEqual(a, b);
}
async function go(req) {
  if (!ok(req)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  try { return NextResponse.json({ ok: true, ...(await runDue()) }); }
  catch (e) { console.error("publish-due", e?.message); return NextResponse.json({ error: "Failed" }, { status: 500 }); }
}
export const GET = go;
export const POST = go;
