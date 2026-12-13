import { NextResponse } from "next/server";

// Clears the shared-password cookie. Clerk accounts sign out in the browser.
export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set("hs_auth", "", { path: "/", maxAge: 0 });
  return res;
}
