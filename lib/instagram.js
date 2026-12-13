import crypto from "crypto";

export const COOKIE = "hs_ig";
export const STATE_COOKIE = "hs_ig_state";
// Instagram API with Instagram Login (Business Login for Instagram): people sign in with Instagram itself,
// so no Facebook Page or business portfolio is needed. Only a professional (Business or Creator) account.
export const GRAPH = "https://graph.instagram.com/" + (process.env.GRAPH_VERSION || "v27.0");
export const SCOPES = ["instagram_business_basic", "instagram_business_manage_insights", "instagram_business_content_publish"];

// The Instagram app ID and secret from Meta: Instagram > API setup with Instagram login (not the main Facebook app ID).
export const igApp = () => ({ id: (process.env.IG_APP_ID || "").trim(), secret: (process.env.IG_APP_SECRET || "").trim() });
export const configured = () => !!(igApp().id && igApp().secret);

// Must match the redirect URI saved in the Meta app exactly.
export function redirectUri(req) {
  if (process.env.IG_REDIRECT_URI) return process.env.IG_REDIRECT_URI;
  return new URL(req.url).origin + "/api/instagram/callback";
}

function key() {
  const seed = process.env.SESSION_SECRET || (process.env.HOOKSMITH_PASSWORD || "") + "|" + (process.env.IG_APP_SECRET || process.env.META_APP_SECRET || "dev");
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
