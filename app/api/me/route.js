import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";

export async function GET() {
  const u = await currentUser();
  const gate = !!(process.env.HOOKSMITH_PASSWORD || (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY));
  return NextResponse.json({ gate, email: u?.email || null });
}
