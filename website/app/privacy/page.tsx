import fs from 'node:fs';
import path from 'node:path';
import Prose from '@/components/Prose';
export const metadata = { title: 'Privacy Policy — SECUREX' };
export default function Privacy() {
  return <div className="wrap"><Prose md={fs.readFileSync(path.join(process.cwd(), 'content', 'privacy.md'), 'utf8')} /></div>;
}
