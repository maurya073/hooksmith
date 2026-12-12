import { createClient } from "@supabase/supabase-js";
import { seal, unseal, COOKIE } from "./instagram";
import { currentUser } from "./supabase/server";

// Admin client (server only). Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
function admin() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}
const cookieOpts = (expires) => ({ httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: Math.max(0, Math.floor((expires - Date.now()) / 1000)) });

// Where the Instagram link lives: in the database for a signed-in person, in an encrypted cookie otherwise.
export async function loadConn(req) {
  const user = await currentUser(); const db = admin();
  if (user && db) {
    const { data } = await db.from("instagram_connections").select("*").eq("user_id", user.id).maybeSingle();
    if (!data) return { user, conn: null };
    const s = unseal(data.token_enc);
    if (!s) return { user, conn: null };
    return { user, conn: { token: s.token, id: data.ig_id, username: data.username, expires: new Date(data.expires_at).getTime() } };
  }
  const c = req.cookies.get(COOKIE)?.value; const s = c ? unseal(c) : null;
  return { user, conn: s && s.expires > Date.now() ? s : null };
}

export async function saveConn(res, s) {
  const user = await currentUser(); const db = admin();
  if (user && db) {
    const { error } = await db.from("instagram_connections").upsert({
      user_id: user.id, ig_id: s.id, username: s.username, token_enc: seal({ token: s.token }),
      expires_at: new Date(s.expires).toISOString(), updated_at: new Date().toISOString(),
    });
    if (error) throw new Error("save connection " + error.message);
    return;
  }
  res.cookies.set(COOKIE, seal(s), cookieOpts(s.expires));
}

export async function deleteConn(res) {
  const user = await currentUser(); const db = admin();
  if (user && db) await db.from("instagram_connections").delete().eq("user_id", user.id);
  res.cookies.set(COOKIE, "", { path: "/", maxAge: 0 });
}
