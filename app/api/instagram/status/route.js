export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { configured, COOKIE } from "@/lib/instagram";
import { loadConn, deleteConn } from "@/lib/igstore";

export async function GET(req) {
  const { email, conn, migrated, blocked } = await loadConn(req);
  const connected = !!(conn && conn.expires > Date.now());
  const res = NextResponse.json({ configured: configured(), allowed: !blocked, connected, username: connected ? conn.username : null, expires: connected ? conn.expires : null, email });
  if (migrated) res.cookies.set(COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  await deleteConn(res);
  return res;
}
