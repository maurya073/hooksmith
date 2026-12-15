import { NextResponse } from "next/server";
import crypto from "crypto";
import { configured, redirectUri, STATE_COOKIE } from "@/lib/instagram";
import { igAllowed } from "@/lib/who";

// Instagram API with Unified Login: the permissions come from the configuration (config_id), not a scope list.
export async function GET(req) {
  const home = new URL("/", req.url);
  if (!(await igAllowed())) { home.pathname = "/instagram"; home.searchParams.set("ig", "teamonly"); return NextResponse.redirect(home); }
  if (!configured()) { home.searchParams.set("ig", "notconfigured"); return NextResponse.redirect(home); }
  const state = crypto.randomBytes(16).toString("hex");
  const u = new URL("https://www.facebook.com/dialog/oauth");
  u.searchParams.set("client_id", process.env.META_APP_ID);
  u.searchParams.set("config_id", process.env.IG_CONFIG_ID);
  u.searchParams.set("redirect_uri", redirectUri(req));
  u.searchParams.set("response_type", "code");
  u.searchParams.set("override_default_response_type", "true");
  u.searchParams.set("state", state);
  const res = NextResponse.redirect(u);
  res.cookies.set(STATE_COOKIE, state, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 });
  return res;
}
