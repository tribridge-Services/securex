import qrcode from 'qrcode-generator';

export default function QR({ value, size = 200 }: { value: string; size?: number }) {
  const q = qrcode(0, 'M');
  q.addData(value);
  q.make();
  const n = q.getModuleCount();
  const cells: React.ReactNode[] = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) cells.push(<rect key={`${r}-${c}`} x={c + 4} y={r + 4} width="1.02" height="1.02" fill="#000" />);
  return <svg width={size} height={size} viewBox={`0 0 ${n + 8} ${n + 8}`} role="img" aria-label="QR code for the share link"><rect width={n + 8} height={n + 8} fill="#fff" />{cells}</svg>;
}
