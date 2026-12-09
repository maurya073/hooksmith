import { NextResponse } from "next/server";
import { configured, redirectUri, seal, COOKIE, STATE_COOKIE } from "@/lib/instagram";

function back(req, code) {
  const u = new URL("/", req.url); u.searchParams.set("ig", code);
  const res = NextResponse.redirect(u);
  res.cookies.set(STATE_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

export async function GET(req) {
  if (!configured()) return back(req, "notconfigured");
  const q = new URL(req.url).searchParams;
  if (q.get("error")) return back(req, "denied");
  const code = q.get("code");
  const state = q.get("state");
  if (!code || !state || state !== req.cookies.get(STATE_COOKIE)?.value) return back(req, "failed");
  try {
    // 1. code -> short-lived token
    const form = new URLSearchParams({
      client_id: process.env.IG_APP_ID, client_secret: process.env.IG_APP_SECRET,
      grant_type: "authorization_code", redirect_uri: redirectUri(req), code: code.replace(/#_$/, ""),
    });
    const r1 = await fetch("https://api.instagram.com/oauth/access_token", { method: "POST", body: form });
    if (!r1.ok) throw new Error("token " + r1.status + " " + (await r1.text()).slice(0, 200));
    const j1 = await r1.json();
    const short = j1.access_token || j1.data?.[0]?.access_token;
    // 2. short-lived -> long-lived (about 60 days)
    const u2 = new URL("https://graph.instagram.com/access_token");
    u2.searchParams.set("grant_type", "ig_exchange_token");
    u2.searchParams.set("client_secret", process.env.IG_APP_SECRET);
    u2.searchParams.set("access_token", short);
    const r2 = await fetch(u2);
    if (!r2.ok) throw new Error("long " + r2.status + " " + (await r2.text()).slice(0, 200));
    const j2 = await r2.json();
    // 3. who is it
    const u3 = new URL("https://graph.instagram.com/me");
    u3.searchParams.set("fields", "user_id,username,account_type");
    u3.searchParams.set("access_token", j2.access_token);
    const r3 = await fetch(u3);
    if (!r3.ok) throw new Error("me " + r3.status + " " + (await r3.text()).slice(0, 200));
    const me = await r3.json();
    const expires = Date.now() + (j2.expires_in || 5184000) * 1000;
    const res = back(req, "connected");
    res.cookies.set(COOKIE, seal({ token: j2.access_token, id: me.user_id || me.id, username: me.username, type: me.account_type, expires }), {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: Math.floor((expires - Date.now()) / 1000),
    });
    return res;
  } catch (e) {
    console.error("instagram connect error", e?.message);
    return back(req, "failed");
  }
}
