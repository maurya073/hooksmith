import { createClient } from "@supabase/supabase-js";
import path from "path";
import fs from "fs";

export const BUCKET = process.env.SUPABASE_BUCKET || "hooksmith-media";
export const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 50);
export const ALLOWED = { mp4: "video/mp4", mp3: "audio/mpeg" };

// Trim values: keys pasted into a dashboard often pick up a stray space or newline.
const SB_URL = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
const SB_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

export function mode() {
  if (SB_URL && SB_KEY) return "supabase";
  if (process.env.NODE_ENV !== "production") return "local";   // dev only: files go to ./uploads
  return "none";
}
export function admin() {
  return createClient(SB_URL, SB_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}
let bucketReady = false;
export async function ensureBucket(sb) {
  if (bucketReady) return;
  const { data } = await sb.storage.getBucket(BUCKET);
  if (!data) {
    const { error } = await sb.storage.createBucket(BUCKET, { public: false, fileSizeLimit: MAX_MB * 1024 * 1024 });
    // Surface the real reason (wrong key, size limit above the plan's limit, ...) instead of failing later with a vague error.
    if (error && !/already exists|duplicate/i.test(error.message || "")) throw new Error(`Could not create bucket "${BUCKET}": ${error.message}`);
  }
  bucketReady = true;
}
export function localDir() {
  const d = path.join(process.cwd(), "uploads");
  fs.mkdirSync(d, { recursive: true });
  return d;
}
export function safeName(name) {
  const m = /\.([a-z0-9]+)$/i.exec(name || "");
  const ext = m ? m[1].toLowerCase() : "";
  if (!ALLOWED[ext]) return null;
  const base = (name.slice(0, -ext.length - 1) || "file").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "file";
  return { ext, name: `${Date.now()}-${base}.${ext}` };
}
// Each person's files live in their own folder, so nobody sees anyone else's footage.
export function ownerKey(who) { return String(who || "local").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 80) || "local"; }
export function filePath(who, name) { return `files/${ownerKey(who)}/${name}`; }
export function validName(n) { return /^\d{10,}-[a-z0-9-]{1,60}\.(mp4|mp3)$/.test(n || ""); }
