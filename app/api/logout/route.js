import { NextResponse } from "next/server";
import { serverClient } from "@/lib/supabase/server";
import { authConfigured } from "@/lib/supabase/config";

export async function POST() {
  if (authConfigured()) { try { await serverClient().auth.signOut(); } catch {} }
  const res = NextResponse.json({ ok: true });
  res.cookies.set("hs_auth", "", { path: "/", maxAge: 0 });
  return res;
}
