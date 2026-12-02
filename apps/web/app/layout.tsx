import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/cinematic/AppShell';
import { IMAGE_ASSETS } from '@/lib/asset-manifest';
import './globals.css';

const display = localFont({
  variable: '--font-display',
  display: 'swap',
  src: [
    { path: '../public/fonts/cormorant-garamond-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../public/fonts/cormorant-garamond-latin-400-italic.woff2', weight: '400', style: 'italic' },
    { path: '../public/fonts/cormorant-garamond-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../public/fonts/cormorant-garamond-latin-600-normal.woff2', weight: '600', style: 'normal' },
  ],
});

const sans = localFont({
  variable: '--font-sans',
  display: 'swap',
  src: [
    { path: '../public/fonts/dm-sans-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../public/fonts/dm-sans-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../public/fonts/dm-sans-latin-600-normal.woff2', weight: '600', style: 'normal' },
  ],
});

const mono = localFont({
  variable: '--font-mono',
  display: 'swap',
  src: [
    { path: '../public/fonts/ibm-plex-mono-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../public/fonts/ibm-plex-mono-latin-500-normal.woff2', weight: '500', style: 'normal' },
  ],
});

export const metadata: Metadata = {
  // Server-only (not NEXT_PUBLIC): resolves the relative Open Graph image URL.
  metadataBase: new URL(process.env.SITE_URL ?? 'http://localhost:3000'),
  title: 'DEAD AIR',
  description: 'A voice-driven murder mystery. Five suspects. Seven minutes. One recording.',
  icons: { icon: [{ url: IMAGE_ASSETS.brand.favicon, type: 'image/svg+xml' }] },
  openGraph: {
    title: 'DEAD AIR',
    description: 'A voice-driven murder mystery. Five suspects. Seven minutes. One recording.',
    type: 'website',
    images: [{ url: IMAGE_ASSETS.brand.og, width: 1200, height: 630, alt: 'DEAD AIR' }],
  },
  twitter: { card: 'summary_large_image', images: [IMAGE_ASSETS.brand.og] },
};

export const viewport: Viewport = {
  themeColor: '#0e1116', // must match --ink-900 in globals.css (meta tags cannot use CSS vars)
  colorScheme: 'dark',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
