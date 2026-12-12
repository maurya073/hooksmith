import { NextResponse } from "next/server";
import { serverClient } from "@/lib/supabase/server";
import { authConfigured } from "@/lib/supabase/config";

// Google sends people back here with a one-time code; swap it for a session.
export async function GET(req) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  if (authConfigured() && code) {
    const { error } = await serverClient().auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/", url.origin));
  }
  return NextResponse.redirect(new URL("/login?error=1", url.origin));
}
