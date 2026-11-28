import { CONTACT_EMAIL } from '@/lib/config';
export const metadata = { title: 'Contact — SECUREX' };
export default function Contact() {
  return (
    <div className="wrap"><section style={{ maxWidth: 640 }}><p className="eyebrow">Contact</p><h1>Contact Ashraf</h1>
      <p className="sub">Questions, bug reports or abuse reports about SECUREX? Email the founder, Ashraf Abdalla.</p>
      <div className="card"><p><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
        <p className="sub">Never send passwords, one-time codes or files you want to keep private by email.</p></div>
    </section></div>
  );
}
