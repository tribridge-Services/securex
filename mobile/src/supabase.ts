import 'react-native-url-polyfill/auto';
import {createClient} from '@supabase/supabase-js';
import {SX} from './native';
import {SUPABASE_URL, SUPABASE_ANON_KEY} from './config';

// The auth session is encrypted with a key that lives in the Android Keystore.
const storage = {
  getItem: (k: string) => SX.storeGet(k),
  setItem: (k: string, v: string) => SX.storeSet(k, v),
  removeItem: (k: string) => SX.storeRemove(k),
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false},
});
