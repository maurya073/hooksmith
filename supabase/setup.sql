-- Hooksmith storage setup for Supabase.
-- Optional: the app creates this bucket by itself the first time "Your footage" loads.
-- Run this once in Supabase (SQL Editor > New query > paste > Run) if you prefer to
-- set it up by hand, or if the app reports that it could not create the bucket.

-- Private bucket for MP4 and MP3 uploads, 50 MB per file (the free plan's maximum).
-- If you change the name, set SUPABASE_BUCKET to the same name.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hooksmith-media', 'hooksmith-media', false, 52428800, null)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit;

-- No policies are needed. The app only talks to storage from the server with the
-- service role key, which bypasses row level security. Keeping the bucket private
-- with no policies means nobody can read or list files with the public anon key.
-- Files are shown in the app through short-lived signed links (1 hour).
