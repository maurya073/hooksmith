import { NextResponse } from "next/server";
import { configured, unseal, COOKIE } from "@/lib/instagram";

export async function GET(req) {
  const c = req.cookies.get(COOKIE)?.value;
  const s = c ? unseal(c) : null;
  const connected = !!(s && s.expires > Date.now());
  return NextResponse.json({
    configured: configured(),
    connected,
    username: connected ? s.username : null,
    type: connected ? s.type : null,
    expires: connected ? s.expires : null,
  });
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
