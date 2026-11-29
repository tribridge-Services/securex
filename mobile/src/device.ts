import {SX} from './native';

// A random ID that identifies this phone to SECUREX, so a share can be locked to the first device that opens it.
// It lives in the Keystore-encrypted store, so it survives sign-out and sign-in (the same person can open the file
// as often as the share allows) but is not restored onto another phone by a backup. Only a hash is kept on the server.
const RE = /^[A-Za-z0-9_-]{22,128}$/; // keep in sync with supabase/functions/api/device.ts
let cached: Promise<string> | null = null;

export function deviceId(): Promise<string> {
  if (!cached) {
    cached = (async () => {
      const have = await SX.storeGet('device_id');
      if (have && RE.test(have)) return have;
      const id = await SX.randomId();
      await SX.storeSet('device_id', id);
      return id;
    })().catch(e => { cached = null; throw e; }); // retry next time instead of caching a failure
  }
  return cached;
}
