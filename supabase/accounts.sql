-- Run this once in Supabase: SQL Editor > New query > paste > Run.
-- Stores each signed-in person's Instagram link. The token is stored encrypted by the app.
create table if not exists public.instagram_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  ig_id text not null,
  username text,
  token_enc text not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);
-- Only the server (service role key) reads and writes this table. Nobody can read it from a browser.
alter table public.instagram_connections enable row level security;
