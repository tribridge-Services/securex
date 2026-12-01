'use client';
import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase, viewerClient } from './supabase';

// Which sign-in a share-link page should use.
//  - Already signed in on this browser (home page, Received files): use that session, so nobody signs in twice.
//  - Otherwise: a session that lives only in this tab (viewerClient). Someone who just follows a link on a shared
//    or borrowed computer is signed out when the tab closes.
export function useReceiverClient() {
  const [sb, setSb] = useState<SupabaseClient | null>(null);
  const [persistent, setPersistent] = useState(false);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [me, setMe] = useState('');
  const [gen, setGen] = useState(0);

  useEffect(() => {
    let live = true;
    let unsub = () => {};
    (async () => {
      const { data: d0 } = await supabase.auth.getSession();
      if (!live) return;
      const usePersistent = !!d0.session;
      const c = usePersistent ? supabase : viewerClient();
      const { data: d1 } = await c.auth.getSession();
      if (!live) return;
      setSb(c); setPersistent(usePersistent);
      setAuthed(!!d1.session); setMe(d1.session?.user.email ?? '');
      const { data: sub } = c.auth.onAuthStateChange((_e, s) => {
        if (!live) return;
        // After signing out of the long-lived session, offer the tab-only one again.
        if (!s && usePersistent) { setGen(g => g + 1); return; }
        setAuthed(!!s); setMe(s?.user.email ?? '');
      });
      if (!live) sub.subscription.unsubscribe(); else unsub = () => sub.subscription.unsubscribe();
    })();
    return () => { live = false; unsub(); };
  }, [gen]);

  return { sb, persistent, authed, me };
}
