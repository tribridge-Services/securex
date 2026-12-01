import './globals.css';
import Link from 'next/link';
import type { Metadata } from 'next';
import SiteHeader from '@/components/SiteHeader';
import CookieNotice from '@/components/CookieNotice';
import AppBanner from '@/components/AppBanner';

export const metadata: Metadata = {
  title: 'SECUREX — Your Files. Your Control.',
  description: 'Share private files with confidence. Control who can open them, limit how many times they are viewed, and revoke access when you choose.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SiteHeader />
        <AppBanner />
        <main>{children}</main>
        <footer><div className="wrap">
          <span>SECUREX · Your Files. Your Control.<br />Created and founded by Ashraf Abdalla.</span>
          <span><Link href="/privacy">Privacy Policy</Link> · <Link href="/terms">Terms of Service</Link> · <Link href="/about">About</Link></span>
        </div></footer>
        <CookieNotice />
      </body>
    </html>
  );
}
