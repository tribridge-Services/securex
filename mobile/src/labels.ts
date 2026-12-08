export const EVENTS: Record<string, string> = {
  file_protected: 'File protected', file_shared: 'File shared', recipient_authenticated: 'Recipient authenticated',
  open_attempt: 'File opened', access_denied: 'Access denied', access_revoked: 'Access revoked',
  allowance_exhausted: 'Viewing allowance exhausted', screenshot_detected: 'Screenshot detected',
  permissions_updated: 'Permissions updated', share_deleted: 'Share deleted', abuse_reported: 'Abuse reported',
};
export const describeEvent = (e: {event: string; result?: string | null}) => {
  const base = e.event === 'open_attempt' && e.result && e.result !== 'ok' ? 'Access denied' : EVENTS[e.event] ?? e.event;
  return e.event === 'access_denied' || (e.event === 'open_attempt' && e.result !== 'ok') ? `${base} (${(e.result ?? '').replace('_', ' ')})` : base;
};
export const statusOf = (f: {status: string; expires_at: string | null}) =>
  f.status === 'active' && f.expires_at && new Date(f.expires_at) <= new Date() ? 'expired' : f.status;
export const prettySize = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export const prettyType = (m: string) => ({'image/jpeg': 'JPG image', 'image/png': 'PNG image', 'image/webp': 'WEBP image', 'video/mp4': 'MP4 video', 'video/quicktime': 'MOV video', 'application/pdf': 'PDF document'} as Record<string, string>)[m] ?? m;
export const DENIED: Record<string, string> = {
  revoked: 'Access to this file has been revoked by its owner.',
  exhausted: "This file's viewing allowance has been used up. Ask the sender to share it again.",
  expired: 'This share has expired.',
  not_authorized: "This account isn't authorised to open this file. Sign in with the email address the sender used.",
  pending_key: "The sender hasn't finished approving your access yet. Ask them to open SECUREX once, then try again.",
  not_found: 'This file could not be found. It may have been deleted by the sender.',
  device_locked: 'Access denied. This file is locked to the first device it was opened on, and this is a different device. Open it on that device, or ask the sender to share it again.',
  device_required: 'This version of SECUREX is out of date. Update the app and try again.',
  key_unavailable: 'This file was sent before sign-in delivery existed, so it cannot be opened. Ask the sender to send it again.',
};
