import { auth } from "@clerk/nextjs/server";
import { clerkOn } from "./clerk";

// Who is asking: their own account id, the shared team login, or an open local session.
export async function whoAmI() {
  if (clerkOn()) {
    try { const a = await auth(); if (a.userId) return "u_" + a.userId; } catch {}
  }
  return process.env.HOOKSMITH_PASSWORD ? "team" : "local";
}

// Instagram connecting is limited to the team-password login for now (Meta has not approved public use yet).
// Set IG_OPEN_TO_ALL=on in Vercel once Meta approves the app: then every account connects its own Instagram.
export const igOpen = () => /^(on|1|true|yes)$/i.test((process.env.IG_OPEN_TO_ALL || "").trim());
export async function igAllowed() { if (igOpen()) return true; const w = await whoAmI(); return w === "team" || w === "local"; }
