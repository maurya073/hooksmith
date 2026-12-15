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
export async function igAllowed() { const w = await whoAmI(); return w === "team" || w === "local"; }
