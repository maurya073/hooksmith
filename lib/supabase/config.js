export const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const SB_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const authConfigured = () => !!(SB_URL && SB_ANON);
