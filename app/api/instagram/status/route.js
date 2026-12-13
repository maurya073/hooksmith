export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { configured } from "@/lib/instagram";
import { loadConn, deleteConn } from "@/lib/igstore";

export async function GET(req) {
  const { email, conn } = await loadConn(req);
  const connected = !!(conn && conn.expires > Date.now());
  return NextResponse.json({ configured: configured(), connected, username: connected ? conn.username : null, expires: connected ? conn.expires : null, email });
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  await deleteConn(res);
  return res;
}
