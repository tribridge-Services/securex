-- SECUREX 0005: sign-in delivery (REQUIRED). Run AFTER 0001-0004. Safe to re-run.
-- Holds, per browser-delivered file, the file key SEALED (AES-256-GCM) with a secret that exists only in the Edge
-- Function environment (WEB_KEY_SECRET if you set one, otherwise the project's own service-role key). This is what lets a
-- recipient open a picture or video after signing in with their email and an emailed code, with no link.
-- Server-only: row level security is on and no policy exists, so no signed-in user (not even the file's owner) can read it.
create table if not exists public.file_web_keys (
  file_id uuid primary key references public.secure_files(id) on delete cascade,
  sealed text not null,
  created_at timestamptz not null default now()
);
alter table public.file_web_keys enable row level security;
revoke all on public.file_web_keys from anon, authenticated;
