import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { SB_URL, SB_ANON, authConfigured } from "./config";

// A Supabase client that reads and writes the signed-in person's session cookies.
export function serverClient() {
  const store = cookies();
  return createServerClient(SB_URL, SB_ANON, {
    cookies: {
      getAll() { return store.getAll(); },
      setAll(list) { try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch {} },
    },
  });
}

// The signed-in person, or null (also null when accounts are not set up).
export async function currentUser() {
  if (!authConfigured()) return null;
  try { const { data } = await serverClient().auth.getUser(); return data?.user || null; } catch { return null; }
}
