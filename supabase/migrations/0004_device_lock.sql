-- SECUREX 0004: one device per recipient. Run AFTER 0001, 0002 and 0003. Safe to re-run.
-- The first device a recipient opens a share on is remembered (as a one-way hash of a random device ID).
-- That device can open the file as often as the share allows; any other device is refused.
alter table public.file_recipients add column if not exists device_hash text;
alter table public.file_recipients add column if not exists device_bound_at timestamptz;

-- Atomic "first device wins". The row lock means two devices arriving at the same moment cannot both bind.
-- Returns: 'bound' (this call locked the share to p_device), 'ok' (already bound to p_device),
--          'device_locked' (bound to a different device), 'not_authorized' (no such recipient row).
create or replace function public.bind_device(p_file uuid, p_viewer uuid, p_device text) returns text
language plpgsql security definer set search_path = public as $$
declare r file_recipients;
begin
  if p_device is null or length(p_device) = 0 then return 'device_locked'; end if;
  select * into r from file_recipients where file_id = p_file and recipient_id = p_viewer for update;
  if not found then return 'not_authorized'; end if;
  if r.device_hash is null then
    update file_recipients set device_hash = p_device, device_bound_at = now() where id = r.id;
    return 'bound';
  end if;
  if r.device_hash = p_device then return 'ok'; end if;
  return 'device_locked';
end $$;

revoke all on function public.bind_device(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.bind_device(uuid, uuid, text) to service_role;
