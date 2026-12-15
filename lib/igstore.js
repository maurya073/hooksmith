import { auth, clerkClient } from "@clerk/nextjs/server";
import { seal, unseal, COOKIE } from "./instagram";
import { clerkOn } from "./clerk";

const cookieOpts = (expires) => ({ httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: Math.max(0, Math.floor((expires - Date.now()) / 1000)) });

async function userId() {
  if (!clerkOn()) return null;
  try { const a = await auth(); return a.userId || null; } catch { return null; }
}

// The Instagram link is kept on the signed-in person's own account (Clerk private metadata, never sent to the browser).
// Without an account it falls back to an encrypted cookie in this browser.
export async function loadConn(req) {
  const uid = await userId();
  // Team-password login only for now: people signed in with their own account get no Instagram link.
  if (uid && !/^(on|1|true|yes)$/i.test((process.env.IG_OPEN_TO_ALL || "").trim())) return { uid, email: null, conn: null, blocked: true };
  if (uid) {
    try {
      const client = await clerkClient();
      const u = await client.users.getUser(uid);
      const ig = u.privateMetadata?.instagram;
      const s = ig?.enc ? unseal(ig.enc) : null;
      const email = u.primaryEmailAddress?.emailAddress || u.emailAddresses?.[0]?.emailAddress || null;
      if (s && ig.expires > Date.now()) return { uid, email, conn: { token: s.token, id: ig.id, username: ig.username, expires: ig.expires } };
      // Connected while the sign-in session had lapsed: the link sits in the cookie, so move it onto the account now.
      const c = req.cookies.get(COOKIE)?.value; const cs = c ? unseal(c) : null;
      if (cs && cs.expires > Date.now()) {
        await client.users.updateUserMetadata(uid, { privateMetadata: { instagram: { enc: seal({ token: cs.token }), id: cs.id, username: cs.username, expires: cs.expires } } });
        return { uid, email, conn: cs, migrated: true };
      }
      return { uid, email, conn: null };
    } catch { return { uid, email: null, conn: null }; }
  }
  const c = req.cookies.get(COOKIE)?.value; const s = c ? unseal(c) : null;
  return { uid: null, email: null, conn: s && s.expires > Date.now() ? s : null };
}

export async function saveConn(res, s) {
  const uid = await userId();
  if (uid) {
    const client = await clerkClient();
    await client.users.updateUserMetadata(uid, { privateMetadata: { instagram: { enc: seal({ token: s.token }), id: s.id, username: s.username, expires: s.expires } } });
    return;
  }
  res.cookies.set(COOKIE, seal(s), cookieOpts(s.expires));
}

export async function deleteConn(res) {
  const uid = await userId();
  if (uid) {
    try { const client = await clerkClient(); await client.users.updateUserMetadata(uid, { privateMetadata: { instagram: null } }); } catch {}
  }
  res.cookies.set(COOKIE, "", { path: "/", maxAge: 0 });
}
