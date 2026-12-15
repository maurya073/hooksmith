import fs from "fs";
import path from "path";
import { mode, admin, ensureBucket, BUCKET } from "./storage";

// A tiny JSON store for saved ideas, usage counts and reports. It keeps one small file per key in the
// same Supabase bucket the uploads already use, so no extra service or key is needed.
// Without Supabase it uses ./uploads/data on a dev machine, and memory (lost on restart) otherwise.
const mem = new Map();
const clean = k => String(k).replace(/[^a-zA-Z0-9_.-]/g, "_").slice(0, 120);

export async function getJson(key, fallback = null) {
  const k = clean(key);
  try {
    if (mode() === "supabase") {
      const sb = admin(); await ensureBucket(sb);
      const { data, error } = await sb.storage.from(BUCKET).download(`data/${k}.json`);
      if (error || !data) return fallback;
      return JSON.parse(await data.text());
    }
    if (mode() === "local") {
      const f = path.join(process.cwd(), "uploads", "data", k + ".json");
      return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : fallback;
    }
  } catch { return fallback; }
  return mem.has(k) ? mem.get(k) : fallback;
}

export async function setJson(key, value) {
  const k = clean(key);
  const text = JSON.stringify(value);
  if (text.length > 400000) throw new Error("Too much data to save.");
  if (mode() === "supabase") {
    const sb = admin(); await ensureBucket(sb);
    const { error } = await sb.storage.from(BUCKET).upload(`data/${k}.json`, new Blob([text], { type: "application/json" }), { upsert: true, contentType: "application/json" });
    if (error) throw new Error("Could not save: " + error.message);
    return;
  }
  if (mode() === "local") {
    const d = path.join(process.cwd(), "uploads", "data"); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, k + ".json"), text); return;
  }
  mem.set(k, value);
}
