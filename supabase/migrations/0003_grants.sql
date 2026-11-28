-- SECUREX 0003: explicit Data API grants. Run AFTER 0001 and 0002. Safe to re-run.
-- Supabase no longer auto-grants table privileges on new tables, so without this
-- the app gets "permission denied for table profiles" and the API function fails.

grant usage on schema public to anon, authenticated, service_role;

-- Server side (Edge Function "api"): full table access; RLS is bypassed by service_role.
grant select, insert, update, delete on all tables in schema public to service_role;
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to service_role;

-- Signed-in users: read only. RLS policies decide which rows they can see.
grant select on
  public.profiles, public.user_devices, public.secure_files, public.file_recipients,
  public.file_views, public.access_logs, public.revocation_events,
  public.notifications, public.user_settings
to authenticated;

-- Column-level writes the apps rely on (same as 0001/0002, repeated so this file is complete).
grant update (first_name, last_name, avatar_path) on public.profiles to authenticated;
grant insert (user_id, label, platform, public_key) on public.user_devices to authenticated;
grant update (label, last_seen, push_token) on public.user_devices to authenticated;
grant delete on public.user_devices to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant update (theme, notify_opens, notify_capture) on public.user_settings to authenticated;

notify pgrst, 'reload schema';
