import crypto from "crypto";

export const COOKIE = "hs_ig";
export const STATE_COOKIE = "hs_ig_state";
export const SCOPES = ["instagram_business_basic", "instagram_business_content_publish"];

export const configured = () => !!(process.env.IG_APP_ID && process.env.IG_APP_SECRET);

// Must match the redirect URI saved in the Meta app exactly.
export function redirectUri(req) {
  if (process.env.IG_REDIRECT_URI) return process.env.IG_REDIRECT_URI;
  return new URL(req.url).origin + "/api/instagram/callback";
}

function key() {
  const seed = process.env.SESSION_SECRET || (process.env.HOOKSMITH_PASSWORD || "") + "|" + (process.env.IG_APP_SECRET || "dev");
  return crypto.createHash("sha256").update("hooksmith-ig|" + seed).digest();
}

// The access token is kept in an encrypted, httpOnly cookie: no database needed yet.
export function seal(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64url");
}
export function unseal(str) {
  try {
    const b = Buffer.from(str, "base64url");
    const d = crypto.createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"));
  } catch { return null; }
}
