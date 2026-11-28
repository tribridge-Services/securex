-- SECUREX 0002: everything the API function and the apps need. Run AFTER 0001. Safe to re-run.
alter table public.secure_files drop constraint if exists secure_files_size_bytes_check;
alter table public.secure_files add constraint secure_files_size_bytes_check check (size_bytes > 0 and size_bytes <= 52428800);
alter table public.secure_files add column if not exists owner_wrapped_key text;
alter table public.secure_files add column if not exists upload_state text not null default 'pending' check (upload_state in ('pending','ready'));
alter table public.user_devices add column if not exists push_token text;
alter table public.notifications add column if not exists file_id uuid references public.secure_files(id) on delete cascade;

create table if not exists public.abuse_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles(id) on delete set null,
  file_id uuid references public.secure_files(id) on delete set null,
  reason text not null, status text not null default 'open' check (status in ('open','resolved')),
  created_at timestamptz not null default now()
);
create table if not exists public.app_config (key text primary key, value jsonb not null);
create table if not exists public.rate_limits (key text primary key, window_start timestamptz not null default now(), hits int not null default 0);
alter table public.abuse_reports enable row level security;
alter table public.app_config enable row level security;
alter table public.rate_limits enable row level security;
revoke all on public.abuse_reports, public.app_config, public.rate_limits from anon, authenticated;
insert into public.app_config (key, value) values ('max_file_mb', '50') on conflict (key) do nothing;

drop policy if exists own_devices_upd on public.user_devices;
create policy own_devices_upd on public.user_devices for update using (user_id = auth.uid());
grant update (label, last_seen, push_token) on public.user_devices to authenticated;

create or replace function public.hit_rate_limit(p_key text, p_limit int, p_seconds int) returns boolean
language plpgsql security definer set search_path = public as $$
declare h int;
begin
  insert into rate_limits (key, window_start, hits) values (p_key, now(), 1)
  on conflict (key) do update set
    hits = case when rate_limits.window_start < now() - make_interval(secs => p_seconds) then 1 else rate_limits.hits + 1 end,
    window_start = case when rate_limits.window_start < now() - make_interval(secs => p_seconds) then now() else rate_limits.window_start end
  returning hits into h;
  return h <= p_limit;
end $$;

-- Take Back: one transaction, ownership checked inside the database.
create or replace function public.revoke_share(p_file uuid, p_owner uuid, p_recipient uuid default null, p_reason text default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from secure_files where id = p_file and owner_id = p_owner) then raise exception 'not_owner'; end if;
  if p_recipient is null then
    update secure_files set status = 'revoked' where id = p_file and status = 'active';
    update file_recipients set status = 'revoked', wrapped_key = null where file_id = p_file and status <> 'revoked';
  else
    update file_recipients set status = 'revoked', wrapped_key = null where file_id = p_file and recipient_id = p_recipient and status <> 'revoked';
  end if;
  get diagnostics n = row_count;
  insert into revocation_events (file_id, recipient_id, revoked_by, reason) values (p_file, p_recipient, p_owner, p_reason);
  insert into access_logs (owner_id, file_id, actor_id, event, result) values (p_owner, p_file, p_owner, 'access_revoked', 'ok');
  return n;
end $$;

create or replace function public.admin_stats() returns jsonb
language sql security definer set search_path = public stable as $$
  select jsonb_build_object(
    'users', (select count(*) from profiles),
    'suspended', (select count(*) from profiles where suspended),
    'files', (select count(*) from secure_files where status <> 'deleted'),
    'active', (select count(*) from secure_files where status = 'active'),
    'revoked', (select count(*) from secure_files where status = 'revoked'),
    'storage_bytes', (select coalesce(sum(size_bytes), 0) from secure_files where status <> 'deleted'),
    'open_reports', (select count(*) from abuse_reports where status = 'open'),
    'denied_24h', (select count(*) from access_logs where event = 'access_denied' and created_at > now() - interval '24 hours'));
$$;

revoke all on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;
revoke all on function public.revoke_share(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_stats() from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, int, int) to service_role;
grant execute on function public.revoke_share(uuid, uuid, uuid, text) to service_role;
grant execute on function public.admin_stats() to service_role;

-- Storage: protected files are opaque ciphertext blobs only; avatars are private per-user images.
update storage.buckets set file_size_limit = 52428800, allowed_mime_types = array['application/octet-stream'] where id = 'protected-files';
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg','image/png','image/webp']) on conflict (id) do nothing;
drop policy if exists avatars_own on storage.objects;
create policy avatars_own on storage.objects for all to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
