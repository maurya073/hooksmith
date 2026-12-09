import { NextResponse } from "next/server";
import crypto from "crypto";
import { configured, redirectUri, SCOPES, STATE_COOKIE } from "@/lib/instagram";

export async function GET(req) {
  const home = new URL("/", req.url);
  if (!configured()) { home.searchParams.set("ig", "notconfigured"); return NextResponse.redirect(home); }
  const state = crypto.randomBytes(16).toString("hex");
  const u = new URL("https://www.instagram.com/oauth/authorize");
  u.searchParams.set("client_id", process.env.IG_APP_ID);
  u.searchParams.set("redirect_uri", redirectUri(req));
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", SCOPES.join(","));
  u.searchParams.set("state", state);
  const res = NextResponse.redirect(u);
  res.cookies.set(STATE_COOKIE, state, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 });
  return res;
}
