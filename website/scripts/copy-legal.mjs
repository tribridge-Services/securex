// Single source of truth for legal text: ../legal/*.md (shared with the Android app).
import fs from 'node:fs';
import path from 'node:path';
const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'servicestribridge@gmail.com';
fs.mkdirSync('content', { recursive: true });
for (const n of ['about', 'privacy', 'terms']) {
  const src = fs.readFileSync(path.join('..', 'legal', `${n}.md`), 'utf8');
  fs.writeFileSync(path.join('content', `${n}.md`), src.split('[contact email]').join(email));
}
console.log('legal content copied');
