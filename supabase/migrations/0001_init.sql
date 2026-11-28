-- SECUREX schema v1. Clients get read access under RLS; every privileged write
-- (create share, revoke, consume view, log) runs in Edge Functions with service_role.
create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  first_name text, last_name text, avatar_path text,
  is_admin boolean not null default false,
  suspended boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.user_devices (          -- public keys only; private keys stay in Android Keystore
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text, platform text not null default 'android',
  public_key text not null,
  last_seen timestamptz, revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.secure_files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  share_id text not null unique default encode(gen_random_bytes(9), 'hex'),
  file_name text not null, mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 104857600),
  storage_path text, ciphertext_sha256 text,   -- ciphertext only; plaintext never uploaded
  audience text not null default 'listed' check (audience in ('listed','sender_only')),
  max_views int check (max_views is null or max_views > 0),   -- per recipient; 1 = view once
  expires_at timestamptz,
  allow_download boolean not null default false,
  block_capture boolean not null default true,
  status text not null default 'active' check (status in ('active','revoked','deleted')),
  created_at timestamptz not null default now()
);   -- watermark is always on, so it has no column
create index on public.secure_files (owner_id, created_at desc);

create table public.file_recipients (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.secure_files(id) on delete cascade,
  email text not null,
  recipient_id uuid references public.profiles(id) on delete set null,
  wrapped_key text,   -- file key sealed to the recipient device key; the server cannot open it (v1: one device)
  status text not null default 'pending_key' check (status in ('pending_key','active','revoked')),
  views_used int not null default 0,
  created_at timestamptz not null default now(),
  unique (file_id, email)
);
create index on public.file_recipients (lower(email));
create index on public.file_recipients (recipient_id);

create table public.file_views (            -- one row per viewing session = leak-tracing record
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.secure_files(id) on delete cascade,
  viewer_id uuid references public.profiles(id) on delete set null,
  device_id uuid references public.user_devices(id) on delete set null,
  trace_code text not null unique,          -- printed inside the on-screen watermark
  started_at timestamptz not null default now(), ended_at timestamptz
);

create table public.access_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete cascade,
  file_id uuid references public.secure_files(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  event text not null, result text,
  meta jsonb not null default '{}', created_at timestamptz not null default now()
);
create index on public.access_logs (owner_id, created_at desc);

create table public.revocation_events (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.secure_files(id) on delete cascade,
  recipient_id uuid references public.profiles(id) on delete set null,
  revoked_by uuid not null references public.profiles(id),
  reason text, created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null, body text not null, read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  theme text not null default 'system' check (theme in ('system','dark','light')),
  notify_opens boolean not null default true,
  notify_capture boolean not null default true
);

-- Row Level Security --------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['profiles','user_devices','secure_files','file_recipients','file_views',
    'access_logs','revocation_events','notifications','user_settings'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop; end $$;

revoke all on all tables in schema public from anon;
revoke insert, update, delete on all tables in schema public from authenticated;

create policy own_profile on public.profiles for select using (id = auth.uid());
create policy own_profile_upd on public.profiles for update using (id = auth.uid());
grant update (first_name, last_name, avatar_path) on public.profiles to authenticated;

create policy own_devices on public.user_devices for select using (user_id = auth.uid());
create policy own_devices_ins on public.user_devices for insert with check (user_id = auth.uid());
create policy own_devices_del on public.user_devices for delete using (user_id = auth.uid());
grant insert (user_id, label, platform, public_key) on public.user_devices to authenticated;
grant delete on public.user_devices to authenticated;

-- Owners only (no cross-table policy => no RLS recursion). Recipients get metadata via Edge Function.
create policy owner_files on public.secure_files for select using (owner_id = auth.uid());
create policy recipient_rows on public.file_recipients for select using (
  recipient_id = auth.uid()
  or exists (select 1 from public.secure_files s where s.id = file_id and s.owner_id = auth.uid()));
create policy owner_views on public.file_views for select using (
  exists (select 1 from public.secure_files s where s.id = file_id and s.owner_id = auth.uid()));
create policy owner_logs on public.access_logs for select using (owner_id = auth.uid());
create policy owner_revocations on public.revocation_events for select using (
  exists (select 1 from public.secure_files s where s.id = file_id and s.owner_id = auth.uid()));
create policy own_notes on public.notifications for select using (user_id = auth.uid());
create policy own_notes_upd on public.notifications for update using (user_id = auth.uid());
grant update (read_at) on public.notifications to authenticated;
create policy own_settings on public.user_settings for select using (user_id = auth.uid());
create policy own_settings_upd on public.user_settings for update using (user_id = auth.uid());
grant update (theme, notify_opens, notify_capture) on public.user_settings to authenticated;

-- Private bucket: no client policies, access only through short-lived signed URLs from Edge Functions.
insert into storage.buckets (id, name, public) values ('protected-files', 'protected-files', false)
on conflict (id) do nothing;

-- Account bootstrap ------------------------------------------------------------
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email) values (new.id, lower(new.email));
  insert into user_settings (user_id) values (new.id);
  update file_recipients set recipient_id = new.id where lower(email) = lower(new.email) and recipient_id is null;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Dashboard numbers for the signed-in user ------------------------------------------
create function public.my_dashboard_stats() returns jsonb
language sql security definer set search_path = public stable as $$
  select jsonb_build_object(
    'files',   count(*) filter (where status <> 'deleted'),
    'active',  count(*) filter (where status = 'active' and (expires_at is null or expires_at > now())),
    'revoked', count(*) filter (where status = 'revoked'),
    'views',   coalesce((select sum(r.views_used) from file_recipients r
                         join secure_files s on s.id = r.file_id where s.owner_id = auth.uid()), 0))
  from secure_files where owner_id = auth.uid();
$$;
grant execute on function public.my_dashboard_stats() to authenticated;

-- Atomic, server-enforced view allowance. Row locks serialise simultaneous opens,
-- so two sessions can never both consume the last view. Edge Functions only.
create function public.consume_view(p_file uuid, p_viewer uuid) returns text
language plpgsql security definer set search_path = public as $$
declare f secure_files; r file_recipients; res text := 'ok';
begin
  select * into f from secure_files where id = p_file for update;
  if not found then return 'not_found'; end if;
  select * into r from file_recipients where file_id = p_file and recipient_id = p_viewer for update;
  if not found then res := 'not_authorized';
  elsif f.status <> 'active' or r.status = 'revoked' then res := 'revoked';
  elsif f.expires_at is not null and f.expires_at <= now() then res := 'expired';
  elsif r.status <> 'active' then res := 'not_authorized';
  elsif f.max_views is not null and r.views_used >= f.max_views then res := 'exhausted';
  else update file_recipients set views_used = views_used + 1 where id = r.id;
  end if;
  insert into access_logs (owner_id, file_id, actor_id, event, result) values (f.owner_id, f.id, p_viewer, 'open_attempt', res);
  return res;
end $$;
revoke all on function public.consume_view(uuid, uuid) from public, anon, authenticated;
grant execute on function public.consume_view(uuid, uuid) to service_role;
