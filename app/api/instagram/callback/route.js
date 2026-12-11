import { NextResponse } from "next/server";
import { configured, redirectUri, seal, GRAPH, COOKIE, STATE_COOKIE } from "@/lib/instagram";

function back(req, code) {
  const u = new URL("/instagram", req.url); u.searchParams.set("ig", code);
  const res = NextResponse.redirect(u);
  res.cookies.set(STATE_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

async function getJson(url, label) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(label + " " + r.status + " " + (await r.text()).slice(0, 200));
  return r.json();
}

export async function GET(req) {
  if (!configured()) return back(req, "notconfigured");
  const q = new URL(req.url).searchParams;
  if (q.get("error")) return back(req, "denied");
  const code = q.get("code");
  const state = q.get("state");
  if (!code || !state || state !== req.cookies.get(STATE_COOKIE)?.value) return back(req, "failed");
  try {
    // 1. code -> access token (Business Integration System User token), using the Meta app ID and secret
    const u1 = new URL(GRAPH + "/oauth/access_token");
    u1.searchParams.set("client_id", process.env.META_APP_ID);
    u1.searchParams.set("client_secret", process.env.META_APP_SECRET);
    u1.searchParams.set("redirect_uri", redirectUri(req));
    u1.searchParams.set("code", code);
    const t = await getJson(u1, "token");
    // 2. which Instagram account did the person share?
    const u2 = new URL(GRAPH + "/me/assigned_instagram_accounts");
    u2.searchParams.set("fields", "id,username");
    u2.searchParams.set("access_token", t.access_token);
    let list;
    try { list = await getJson(u2, "accounts"); }
    catch { u2.searchParams.delete("fields"); list = await getJson(u2, "accounts-plain"); }
    const acct = list.data?.[0];
    if (!acct) throw new Error("no instagram account shared");
    const expires = Date.now() + (t.expires_in || 5184000) * 1000;
    const res = back(req, "connected");
    res.cookies.set(COOKIE, seal({ token: t.access_token, id: acct.id, username: acct.username || acct.id, expires }), {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: Math.floor((expires - Date.now()) / 1000),
    });
    return res;
  } catch (e) {
    console.error("instagram connect error", e?.message);
    return back(req, "failed");
  }
}
