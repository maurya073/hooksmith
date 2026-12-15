import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { mode, localDir, validName, MAX_MB, ALLOWED, ownerKey } from "@/lib/storage";
import { whoAmI } from "@/lib/who";
async function myDir() { const d = path.join(localDir(), ownerKey(await whoAmI())); fs.mkdirSync(d, { recursive: true }); return d; }

// Always run on request: never serve a file list or storage status baked in at build time.
export const dynamic = "force-dynamic";

// Dev-only storage on your own computer. Disabled in production.
export async function PUT(req) {
  if (mode() !== "local") return NextResponse.json({ error: "Local storage is off." }, { status: 404 });
  const name = new URL(req.url).searchParams.get("name");
  if (!validName(name)) return NextResponse.json({ error: "Bad file name" }, { status: 400 });
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length > MAX_MB * 1024 * 1024) return NextResponse.json({ error: "Too large" }, { status: 413 });
  fs.writeFileSync(path.join(await myDir(), name), buf);
  return NextResponse.json({ ok: true });
}

export async function GET(req) {
  if (mode() !== "local") return NextResponse.json({ error: "Local storage is off." }, { status: 404 });
  const name = new URL(req.url).searchParams.get("name");
  if (!validName(name)) return NextResponse.json({ error: "Bad file name" }, { status: 400 });
  const file = path.join(await myDir(), name);
  if (!fs.existsSync(file)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = fs.readFileSync(file);
  const type = ALLOWED[name.split(".").pop()];
  const range = req.headers.get("range");
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    const start = m && m[1] ? Number(m[1]) : 0;
    const end = m && m[2] ? Math.min(Number(m[2]), buf.length - 1) : buf.length - 1;
    return new Response(buf.subarray(start, end + 1), { status: 206, headers: { "Content-Type": type, "Content-Range": `bytes ${start}-${end}/${buf.length}`, "Accept-Ranges": "bytes", "Content-Length": String(end - start + 1) } });
  }
  return new Response(buf, { headers: { "Content-Type": type, "Accept-Ranges": "bytes", "Content-Length": String(buf.length) } });
}
