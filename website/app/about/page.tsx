import fs from 'node:fs';
import path from 'node:path';
import Prose from '@/components/Prose';
export const metadata = { title: 'About — SECUREX' };
export default function About() {
  const md = fs.readFileSync(path.join(process.cwd(), 'content', 'about.md'), 'utf8');
  return <div className="wrap"><Prose md={md} /><p className="sub" style={{ maxWidth: 760, margin: '0 auto 40px' }}>Created and founded by Ashraf Abdalla.</p></div>;
}
