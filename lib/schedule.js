import { getJson, setJson } from "./store";
import { seal, unseal } from "./instagram";
import { graph } from "./igapi";
import { admin, BUCKET, mode, filePath } from "./storage";

// Instagram has no "post later" option for Reels in its API, so Hooksmith keeps the scheduled posts itself
// and a small job (every few minutes) publishes the ones that are due.
// States: scheduled -> processing (Instagram is preparing the video) -> posted | failed | cancelled.
const jobsKey = who => `sched_${who}`;
export const publicJob = ({ sealed, ...j }) => j;

async function touchIndex(who, pending) {
  const idx = (await getJson("sched_index", [])) || [];
  const has = idx.includes(who);
  if (pending && !has) await setJson("sched_index", [...idx, who]);
  if (!pending && has) await setJson("sched_index", idx.filter(x => x !== who));
}
export async function listJobs(who) { return (await getJson(jobsKey(who), [])) || []; }
export async function saveJobs(who, jobs) {
  await setJson(jobsKey(who), jobs.slice(0, 60));
  await touchIndex(who, jobs.some(j => ["scheduled", "processing"].includes(j.status)));
}
export function newJob({ name, caption, at, how, conn }) {
  return { id: "j" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name, caption, at, how, status: "scheduled", username: conn.username,
    createdAt: new Date().toISOString(), sealed: seal({ token: conn.token, id: conn.id, username: conn.username, expires: conn.expires }) };
}

async function check(j, conn) {
  const s = await graph(`/${j.container}`, conn.token, { fields: "status_code,status" });
  const code = s.status_code || "IN_PROGRESS";
  if (code === "FINISHED") {
    const p = await graph(`/${conn.id}/media_publish`, conn.token, { creation_id: j.container }, "POST");
    let link = null; try { link = (await graph(`/${p.id}`, conn.token, { fields: "permalink" })).permalink || null; } catch {}
    Object.assign(j, { status: "posted", link, postedAt: new Date().toISOString(), sealed: undefined });
    return true;
  }
  if (code === "ERROR" || code === "EXPIRED") { Object.assign(j, { status: "failed", error: "Instagram could not use this video" + (s.status ? ": " + s.status : ". Reels must be MP4, 3 seconds to 15 minutes long."), sealed: undefined }); return true; }
  if (Date.now() - Date.parse(j.startedAt) > 40 * 60000) { Object.assign(j, { status: "failed", error: "Instagram took too long to prepare the video.", sealed: undefined }); return true; }
  return false;
}

async function start(j, conn, who) {
  if (mode() !== "supabase") throw new Error("Posting needs Supabase storage.");
  const { data, error } = await admin().storage.from(BUCKET).createSignedUrl(filePath(who, j.name), 3600);
  if (error || !data?.signedUrl) throw new Error("The video is no longer in storage.");
  const c = await graph(`/${conn.id}/media`, conn.token, { media_type: "REELS", video_url: data.signedUrl, caption: j.caption, share_to_feed: "true" }, "POST");
  Object.assign(j, { status: "processing", container: c.id, startedAt: new Date().toISOString() });
}

const wait = ms => new Promise(r => setTimeout(r, ms));

// Called by the job. Returns counts. Stops early if it is running out of time.
export async function runDue() {
  const t0 = Date.now(), out = { started: 0, posted: 0, failed: 0 };
  const idx = (await getJson("sched_index", [])) || [];
  for (const who of idx) {
    if (Date.now() - t0 > 40000) break;
    const jobs = await listJobs(who);
    const touched = new Set();
    for (const j of jobs) {
      if (Date.now() - t0 > 45000) break;
      const due = j.status === "scheduled" && Date.parse(j.at) <= Date.now();
      if (!due && j.status !== "processing") continue;
      const conn = j.sealed ? unseal(j.sealed) : null;
      try {
        if (!conn || conn.expires < Date.now()) throw new Error("The Instagram connection expired. Connect again and reschedule.");
        if (due) { await start(j, conn, who); out.started++; }
        for (let i = 0; i < 4 && j.status === "processing"; i++) { if (await check(j, conn)) break; await wait(5000); }
        if (j.status === "posted") out.posted++;
      } catch (e) {
        Object.assign(j, { status: "failed", error: String(e.message || "Could not post.").slice(0, 300), sealed: undefined }); out.failed++;
      }
      touched.add(j.id);
    }
    if (touched.size) {
      // Re-read before saving, so a Cancel pressed while this run was posting is not overwritten.
      const fresh = await listJobs(who);
      for (const j of jobs) {
        if (!touched.has(j.id)) continue;
        const i = fresh.findIndex(x => x.id === j.id);
        if (i < 0) fresh.unshift(j);
        else if (fresh[i].status === "cancelled" && j.status !== "posted") continue;
        else fresh[i] = j;
      }
      await saveJobs(who, fresh);
    }
  }
  return out;
}
