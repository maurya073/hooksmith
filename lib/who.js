import { auth } from "@clerk/nextjs/server";
import { clerkOn } from "./clerk";

// Who is asking: their own account id, the shared team login, or an open local session.
export async function whoAmI() {
  if (clerkOn()) {
    try { const a = await auth(); if (a.userId) return "u_" + a.userId; } catch {}
  }
  return process.env.HOOKSMITH_PASSWORD ? "team" : "local";
}
