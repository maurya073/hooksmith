export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { clerkOn } from "@/lib/clerk";

export async function GET() {
  const clerk = clerkOn();
  let email = null;
  if (clerk) { try { const u = await currentUser(); email = u?.primaryEmailAddress?.emailAddress || u?.emailAddresses?.[0]?.emailAddress || null; } catch {} }
  return NextResponse.json({ gate: clerk || !!process.env.HOOKSMITH_PASSWORD, clerk, email });
}
