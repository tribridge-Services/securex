import {supabase} from './supabase';
import {SUPABASE_URL, SUPABASE_ANON_KEY} from './config';
import {deviceId} from './device';

const ERR: Record<string, string> = {
  unauthorized: 'Your session expired. Sign in again.',
  account_suspended: 'This account has been suspended.',
  rate_limited: 'Too many requests. Wait a minute and try again.',
  unsupported_type: 'This file type is not supported.',
  bad_size: 'This file is too large.',
  bad_expiry: 'Choose an expiry time in the future.',
  no_recipients: 'Add at least one recipient email.',
  bad_email: 'That email address is not valid.',
  not_owner: 'Only the owner of this file can do that.',
  not_found: 'This file could not be found.',
  not_active: 'This share is no longer active.',
  upload_missing: 'The upload did not finish. Try again.',
  missing_web_key: 'The server did not accept the file key. Update the app and try again.',
  key_store_failed: 'The server could not store the key that lets your recipients open this file. Run migration 0005 in the Supabase SQL Editor, then try again.',
  server_error: 'Something went wrong on our side. Try again.',
};
export const friendly = (e: any): string => {
  const m = String(e?.message ?? e ?? '');
  if (m.startsWith('{') || m.length > 200) return 'Something went wrong on the server. Try again in a minute.';
  if (/Network request failed|timeout|Failed to connect|Unable to resolve host|upload_failed|download_failed/i.test(m)) return 'No connection, or the connection dropped. Check your network and try again.';
  return ERR[m] ?? m ?? 'Something went wrong. Try again.';
};

export async function api<T = any>(action: string, body: object = {}): Promise<T> {
  const {data} = await supabase.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/api`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${data.session?.access_token ?? ''}`},
    // device_id lets the server lock a share to the first device that opens it (see supabase/functions/api).
    body: JSON.stringify({action, device_id: await deviceId(), ...body}),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? 'server_error');
  return j as T;
}

export async function retry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  let last: any;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) { last = e; await new Promise(r => setTimeout(r, 800 * (i + 1))); }
  }
  throw last;
}
