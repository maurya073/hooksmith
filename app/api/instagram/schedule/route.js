export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { loadConn } from "@/lib/igstore";
import { validName, mode, admin, BUCKET, filePath } from "@/lib/storage";
import { whoAmI } from "@/lib/who";
import { listJobs, saveJobs, newJob, publicJob } from "@/lib/schedule";

const MIN = 10 * 60000, MAX = 28 * 24 * 3600000;

export async function GET() {
  const jobs = await listJobs(await whoAmI());
  return NextResponse.json({ jobs: jobs.map(publicJob), jobReady: !!process.env.CRON_SECRET });
}

// POST { name, caption, at (ISO time), how: "auto" | "manual" }
export async function POST(req) {
  const { conn } = await loadConn(req);
  if (!conn) return NextResponse.json({ error: "Connect Instagram first." }, { status: 401 });
  if (mode() !== "supabase") return NextResponse.json({ error: "Scheduling needs Supabase storage." }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || "");
  if (!validName(name) || !name.endsWith(".mp4")) return NextResponse.json({ error: "Pick an MP4 video from Your footage." }, { status: 400 });
  const owner = await whoAmI();
  try { const chk = await admin().storage.from(BUCKET).createSignedUrl(filePath(owner, name), 60); if (chk.error || !chk.data?.signedUrl) throw 0; }
  catch { return NextResponse.json({ error: "That video is not in your footage. Upload it first." }, { status: 400 }); }
  const t = Date.parse(b.at);
  if (!Number.isFinite(t)) return NextResponse.json({ error: "Pick a date and time." }, { status: 400 });
  if (t < Date.now() + MIN) return NextResponse.json({ error: "Pick a time at least 10 minutes from now." }, { status: 400 });
  if (t > Date.now() + MAX) return NextResponse.json({ error: "You can schedule up to 28 days ahead." }, { status: 400 });
  if (t > conn.expires) return NextResponse.json({ error: "Your Instagram connection ends before that time. Pick an earlier time or reconnect." }, { status: 400 });
  const who = await whoAmI();
  const jobs = await listJobs(who);
  if (jobs.filter(j => j.status === "scheduled").length >= 20) return NextResponse.json({ error: "You have 20 scheduled Reels. Cancel one first." }, { status: 400 });
  const job = newJob({ name, caption: String(b.caption || "").slice(0, 2200), at: new Date(t).toISOString(), how: b.how === "auto" ? "auto" : "manual", conn });
  await saveJobs(who, [job, ...jobs]);
  return NextResponse.json({ job: publicJob(job), jobReady: !!process.env.CRON_SECRET });
}

export async function DELETE(req) {
  const id = new URL(req.url).searchParams.get("id");
  const who = await whoAmI();
  const jobs = await listJobs(who);
  const j = jobs.find(x => x.id === id);
  if (j && j.status === "scheduled") Object.assign(j, { status: "cancelled", sealed: undefined });
  await saveJobs(who, jobs);
  return NextResponse.json({ ok: true });
}
