import fs from 'node:fs';
import path from 'node:path';
import Prose from '@/components/Prose';
export const metadata = { title: 'Terms of Service — SECUREX' };
export default function Terms() {
  return <div className="wrap"><Prose md={fs.readFileSync(path.join(process.cwd(), 'content', 'terms.md'), 'utf8')} /></div>;
}
