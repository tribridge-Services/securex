'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import ReceivedList from '@/components/ReceivedList';

export default function Received() {
  const r = useRouter();
  const [email, setEmail] = useState<string | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) r.replace('/signin'); else setEmail(data.session.user.email ?? '');
    });
  }, [r]);

  if (email === null) return <div className="wrap"><section><p className="sub">Loading…</p></section></div>;
  return (
    <div className="wrap"><section>
      <p className="eyebrow">Received</p><h1 style={{ fontSize: 34 }}>Received files</h1>
      <p className="sub">Protected files other people have shared with {email || 'you'}. Access is tied to this email address.</p>
      <input type="search" aria-label="Search received files" placeholder="Search received files" value={q} onChange={e => setQ(e.target.value)} />
      <ReceivedList q={q} />
    </section></div>
  );
}
