import './globals.css';
import Link from 'next/link';
import type { Metadata } from 'next';
import Logo from '@/components/Logo';
import ThemeToggle from '@/components/ThemeToggle';

export const metadata: Metadata = {
  title: 'SECUREX — Your Files. Your Control.',
  description: 'Share private files with confidence. Control who can open them, limit how many times they are viewed, and revoke access when you choose.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top"><div className="wrap">
          <Link href="/" className="brand"><Logo size={30} />SECUREX</Link>
          <nav aria-label="Main">
            <Link href="/features">Features</Link><Link href="/how-it-works">How it works</Link><Link href="/security">Security</Link>
            <Link href="/about">About</Link><Link href="/protect">Send a file</Link><Link href="/contact">Contact</Link><Link href="/signin">Sign in</Link><ThemeToggle />
          </nav>
        </div></header>
        <main>{children}</main>
        <footer><div className="wrap">
          <span>SECUREX · Your Files. Your Control.<br />Created and founded by Ashraf Abdalla.</span>
          <span><Link href="/privacy">Privacy Policy</Link> · <Link href="/terms">Terms of Service</Link> · <Link href="/about">About</Link></span>
        </div></footer>
      </body>
    </html>
  );
}
