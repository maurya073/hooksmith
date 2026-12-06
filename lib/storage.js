import { createClient } from "@supabase/supabase-js";
import path from "path";
import fs from "fs";

export const BUCKET = process.env.SUPABASE_BUCKET || "hooksmith-media";
export const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 50);
export const ALLOWED = { mp4: "video/mp4", mp3: "audio/mpeg" };

export function mode() {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) return "supabase";
  if (process.env.NODE_ENV !== "production") return "local";   // dev only: files go to ./uploads
  return "none";
}
export function admin() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
}
export async function ensureBucket(sb) {
  const { data } = await sb.storage.getBucket(BUCKET);
  if (!data) await sb.storage.createBucket(BUCKET, { public: false, fileSizeLimit: MAX_MB * 1024 * 1024 });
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
export function validName(n) { return /^\d{10,}-[a-z0-9-]{1,60}\.(mp4|mp3)$/.test(n || ""); }
