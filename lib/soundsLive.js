import { getJson, setJson } from "./store";
import { MOODS } from "./sounds";

// Finds this week's trending Instagram Reels sounds with Gemini's Google Search tool and keeps them for a few days.
// If it fails for any reason, Hooksmith simply keeps using the built-in list in lib/sounds.js.
const KEY = "sounds_live";
const FRESH_DAYS = 10, REFRESH_DAYS = 3;
const day = ms => ms / 86400000;
const clip = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export async function getLiveSounds() {
  const s = await getJson(KEY, null);
  if (!s?.at || !Array.isArray(s.sounds) || day(Date.now() - Date.parse(s.at)) > FRESH_DAYS) return null;
  return s;
}

function parse(text) {
  const a = text.indexOf("["), b = text.lastIndexOf("]");
  if (a < 0 || b < a) throw new Error("No list in the answer");
  const raw = JSON.parse(text.slice(a, b + 1));
  const out = raw.map((x, i) => ({
    id: "live" + i, title: clip(x.title, 90), artist: clip(x.artist, 90),
    mood: MOODS.includes(x.mood) ? x.mood : "energetic", heat: Math.max(20, 100 - i * 4),
    use: clip(x.use, 80) || "Trending this week", own: !!x.own,
    until: /^\d{4}-\d{2}-\d{2}$/.test(x.until || "") ? x.until : undefined,
  })).filter(x => x.title.length > 1);
  if (out.length < 8) throw new Error("Too few sounds found");
  return out.slice(0, 20);
}

export async function searchSounds() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("No Gemini key");
  const today = new Date().toISOString().slice(0, 10);
  const prompt = `Today is ${today}. Use Google Search to find the songs and audio that are trending on Instagram Reels THIS WEEK (look at pages dated within the last 10 days from sites like Virlo, CreatorDB, Later, SocialPilot, SocialBee, NewEngen). Return ONLY a JSON array of 14 to 18 items, hottest first. Each item: {"title":string,"artist":string,"mood":one of ${MOODS.join(", ")},"use":string of at most 10 words on how a small business could use it,"own":true only if it is an original or meme sound,"until":"YYYY-MM-DD" only for seasonal songs (the date they stop being relevant)}. Only include sounds that the pages actually name. Never invent titles or artists.`;
  const models = [...new Set([process.env.GEMINI_MODEL, "gemini-3.5-flash-lite", "gemini-flash-latest"].filter(Boolean))];
  let last = "";
  for (const model of models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { maxOutputTokens: 4000 } }),
      signal: AbortSignal.timeout(40000),
    }).catch(e => ({ ok: false, status: 503, text: async () => String(e.message) }));
    if (r.ok) {
      const j = await r.json();
      return parse((j.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join(""));
    }
    last = "HTTP " + r.status + " " + (await r.text()).slice(0, 160);
    if (![404, 429, 500, 503].includes(r.status)) break;
  }
  throw new Error(last || "Search failed");
}

// Refresh when the saved list is older than 3 days. A short lock stops several visitors from searching at once.
export async function refreshIfStale() {
  try {
    const s = await getJson(KEY, null);
    if (s?.at && day(Date.now() - Date.parse(s.at)) < REFRESH_DAYS) return;
    const lock = await getJson("sounds_lock", null);
    if (lock && Date.now() - lock < 10 * 60000) return;
    await setJson("sounds_lock", Date.now());
    const sounds = await searchSounds();
    await setJson(KEY, { at: new Date().toISOString(), sounds });
  } catch (e) { console.warn("[sounds] refresh failed:", String(e.message).slice(0, 150)); }
}
