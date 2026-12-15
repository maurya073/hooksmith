import { getJson, setJson } from "./store";
import { whoAmI } from "./who";

// Daily caps per person so one account cannot run up the AI bill. Change with LIMIT_IDEAS, LIMIT_CLIPS, LIMIT_EDITS.
const CAPS = {
  ideas: Number(process.env.LIMIT_IDEAS || 30),
  clips: Number(process.env.LIMIT_CLIPS || 8),
  edits: Number(process.env.LIMIT_EDITS || 40),
  report: Number(process.env.LIMIT_REPORT || 10),
};
// The shared team login is one "person" for many people, so it gets a bigger share.
const TEAM_X = 4;

export async function takeOne(kind) {
  const who = await whoAmI();
  const cap = CAPS[kind] * (who === "team" ? TEAM_X : 1);
  const day = new Date().toISOString().slice(0, 10);
  const key = `usage_${who}_${day}`;
  const u = (await getJson(key, {})) || {};
  if ((u[kind] || 0) >= cap) return { ok: false, cap, message: `Daily limit reached (${cap} ${kind} per day). Try again tomorrow.` };
  u[kind] = (u[kind] || 0) + 1;
  try { await setJson(key, u); } catch {}
  return { ok: true, cap, left: cap - u[kind] };
}
