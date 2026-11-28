'use client';
import { useState } from 'react';

// An illustration of the share lifecycle. No real file or server is involved.
export default function Demo() {
  const [views, setViews] = useState(0);
  const [revoked, setRevoked] = useState(false);
  const limit = 2;
  const state = revoked ? 'REVOKED' : views >= limit ? 'ALLOWANCE USED' : 'ACTIVE';
  const color = revoked ? 'var(--danger)' : views >= limit ? 'var(--warn)' : 'var(--ok)';
  return (
    <div className="card glass" aria-live="polite">
      <p className="eyebrow">Interactive illustration · no real file</p>
      <h3>quarterly-report.pdf</h3>
      <p className="sub">Shared with maya@example.com · {limit} views allowed</p>
      <p><span className="badge" style={{ color, borderColor: color }}>{state}</span> <span className="sub">Views used: {views}/{limit}</span></p>
      <div className="row">
        <button className="btn ghost small" disabled={revoked || views >= limit} onClick={() => setViews(v => v + 1)}>Recipient opens it</button>
        <button className="btn danger small" disabled={revoked} onClick={() => setRevoked(true)}>Take back</button>
        <button className="btn ghost small" onClick={() => { setViews(0); setRevoked(false); }}>Reset</button>
      </div>
      {revoked ? <p className="notice">Access to this file has been revoked by its owner.</p> : views >= limit ? <p className="notice warn">Viewing allowance used. Further attempts are denied by the server.</p> : null}
    </div>
  );
}
