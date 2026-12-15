export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { NextResponse } from "next/server";
import { loadConn } from "@/lib/igstore";
import { buildReport } from "@/lib/report";
import { getJson, setJson } from "@/lib/store";
import { whoAmI } from "@/lib/who";
import { takeOne } from "@/lib/limits";

// GET: the last saved report. POST: read the account again (pass tz = Date.getTimezoneOffset()).
export async function GET() {
  const r = await getJson(`report_${await whoAmI()}`, null);
  return NextResponse.json({ report: r });
}
export async function POST(req) {
  const { conn } = await loadConn(req);
  if (!conn) return NextResponse.json({ error: "Connect Instagram first." }, { status: 401 });
  const lim = await takeOne("report");
  if (!lim.ok) return NextResponse.json({ error: lim.message }, { status: 429 });
  const b = await req.json().catch(() => ({}));
  const tz = Number.isFinite(Number(b.tz)) ? Number(b.tz) : 0;
  try {
    const report = await buildReport(conn, tz);
    if (!report.ok) return NextResponse.json({ error: report.message }, { status: 200 });
    await setJson(`report_${await whoAmI()}`, report);
    return NextResponse.json({ report });
  } catch (e) {
    console.error("report error", e?.message);
    return NextResponse.json({ error: "Could not read your account: " + e.message }, { status: 502 });
  }
}
