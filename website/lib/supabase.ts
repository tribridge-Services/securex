import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config';
import { deviceId } from './device';

export const supabase = createClient(SUPABASE_URL || 'http://localhost', SUPABASE_ANON_KEY || 'anon');

// Receivers get a session that lives only in this browser tab: closing the tab signs them out.
let vc: SupabaseClient | null = null;
export function viewerClient(): SupabaseClient {
  if (!vc) vc = createClient(SUPABASE_URL || 'http://localhost', SUPABASE_ANON_KEY || 'anon', {
    auth: { storage: window.sessionStorage, storageKey: 'sx-viewer-auth', persistSession: true, autoRefreshToken: true },
  });
  return vc;
}

export async function apiWith<T = any>(c: SupabaseClient, action: string, body: object = {}, keepalive = false): Promise<T> {
  const { data } = await c.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/api`, {
    method: 'POST', keepalive,
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${data.session?.access_token ?? ''}` },
    // device_id lets the server lock a share to the first device that opens it (see supabase/functions/api).
    body: JSON.stringify({ action, device_id: deviceId(), ...body }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e: any = new Error(j.error ?? 'server_error'); if (j.detail) e.detail = String(j.detail); throw e; }
  return j as T;
}
export const api = <T = any>(action: string, body: object = {}, keepalive = false) => apiWith<T>(supabase, action, body, keepalive);
