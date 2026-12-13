import { NextResponse } from "next/server";
import { configured, igApp, redirectUri, GRAPH, STATE_COOKIE } from "@/lib/instagram";
import { saveConn } from "@/lib/igstore";

function back(req, code) {
  const u = new URL("/instagram", req.url); u.searchParams.set("ig", code);
  const res = NextResponse.redirect(u);
  res.cookies.set(STATE_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

async function json(r, label) {
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error || j.error_type) throw new Error(label + " " + r.status + " " + JSON.stringify(j.error || j.error_message || j).slice(0, 200));
  return j;
}

// Instagram sends the person back here with a one-time code.
export async function GET(req) {
  if (!configured()) return back(req, "notconfigured");
  const q = new URL(req.url).searchParams;
  if (q.get("error")) return back(req, "denied");
  // Instagram sometimes adds "#_" to the code; it is not part of it.
  const code = (q.get("code") || "").replace(/#_$/, "");
  const state = q.get("state");
  if (!code || !state || state !== req.cookies.get(STATE_COOKIE)?.value) return back(req, "failed");
  const { id, secret } = igApp();
  try {
    // 1. code -> short-lived token (about 1 hour)
    const body = new URLSearchParams({ client_id: id, client_secret: secret, grant_type: "authorization_code", redirect_uri: redirectUri(req), code });
    const t1 = await json(await fetch("https://api.instagram.com/oauth/access_token", { method: "POST", body, cache: "no-store" }), "token");
    const short = t1.access_token || t1.data?.[0]?.access_token;
    if (!short) throw new Error("no token");
    // 2. short -> long-lived token (60 days)
    const u2 = new URL("https://graph.instagram.com/access_token");
    u2.searchParams.set("grant_type", "ig_exchange_token");
    u2.searchParams.set("client_secret", secret);
    u2.searchParams.set("access_token", short);
    const t2 = await json(await fetch(u2, { cache: "no-store" }), "long-token");
    // 3. who is it? user_id is the Instagram professional account ID used for media, insights and posting.
    const u3 = new URL(GRAPH + "/me");
    u3.searchParams.set("fields", "user_id,username");
    u3.searchParams.set("access_token", t2.access_token);
    const me = await json(await fetch(u3, { cache: "no-store" }), "me");
    const expires = Date.now() + (t2.expires_in || 5184000) * 1000;
    const res = back(req, "connected");
    await saveConn(res, { token: t2.access_token, id: String(me.user_id || me.id), username: me.username || String(me.user_id || me.id), expires });
    return res;
  } catch (e) {
    console.error("instagram connect error", e?.message);
    return back(req, "failed");
  }
}
