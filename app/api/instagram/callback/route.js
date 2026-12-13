import { NextResponse } from "next/server";
import { configured, redirectUri, GRAPH, STATE_COOKIE } from "@/lib/instagram";
import { saveConn } from "@/lib/igstore";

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
    let t = await getJson(u1, "token");
    // 1b. a user access token lasts about 2 hours: swap it for the 60-day one. System-user tokens refuse this; keep them as they are.
    try {
      const ux = new URL(GRAPH + "/oauth/access_token");
      ux.searchParams.set("grant_type", "fb_exchange_token");
      ux.searchParams.set("client_id", process.env.META_APP_ID);
      ux.searchParams.set("client_secret", process.env.META_APP_SECRET);
      ux.searchParams.set("fb_exchange_token", t.access_token);
      const long = await getJson(ux, "long-token");
      if (long.access_token) t = long;
    } catch {}
    // 2. which Instagram account did the person share?
    const u2 = new URL(GRAPH + "/me/assigned_instagram_accounts");
    u2.searchParams.set("fields", "id,username");
    u2.searchParams.set("access_token", t.access_token);
    let acct = null;
    try { acct = (await getJson(u2, "accounts")).data?.[0] || null; }
    catch { try { u2.searchParams.delete("fields"); acct = (await getJson(u2, "accounts-plain")).data?.[0] || null; } catch {} }
    // 2b. with a user access token the Instagram account is found through the Facebook Page it is linked to.
    if (!acct) {
      const u3 = new URL(GRAPH + "/me/accounts");
      u3.searchParams.set("fields", "instagram_business_account{id,username}");
      u3.searchParams.set("access_token", t.access_token);
      const pages = (await getJson(u3, "pages")).data || [];
      acct = pages.map(p => p.instagram_business_account).find(Boolean) || null;
    }
    if (!acct) throw new Error("no instagram account shared");
    const expires = Date.now() + (t.expires_in || 5184000) * 1000;
    const res = back(req, "connected");
    await saveConn(res, { token: t.access_token, id: acct.id, username: acct.username || acct.id, expires });
    return res;
  } catch (e) {
    console.error("instagram connect error", e?.message);
    return back(req, "failed");
  }
}
