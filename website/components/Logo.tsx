// Shield containing an eye whose pupil is an X. `animated` draws the shield and pulses the eye.
export default function Logo({ size = 64, animated = false }: { size?: number; animated?: boolean }) {
  return (
    <svg className={animated ? 'logo animated' : 'logo'} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="SECUREX logo">
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1677FF" /><stop offset="1" stopColor="#35A7FF" /></linearGradient>
      </defs>
      <path className="shield" d="M32 4 54 12v18c0 14-10 24-22 30C20 54 10 44 10 30V12z" fill="var(--bg2)" stroke="url(#lg)" strokeWidth="3" strokeLinejoin="round" />
      <path className="eye" d="M16 32q16-14 32 0q-16 14-32 0z" fill="none" stroke="#35A7FF" strokeWidth="2.5" strokeLinejoin="round" />
      <path className="x" d="M28 28l8 8M36 28l-8 8" stroke="var(--text)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
