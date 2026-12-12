import { createBrowserClient } from "@supabase/ssr";
import { SB_URL, SB_ANON } from "./config";
export const browserClient = () => createBrowserClient(SB_URL, SB_ANON);
