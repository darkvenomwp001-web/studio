import type { Metadata, Viewport } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';
import './globals.css';
import { cn } from '@/lib/utils';
import ClientRootProviders from '@/components/layout/ClientRootProviders';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-space-grotesk' });

export const viewport: Viewport = {
  themeColor: '#090d16',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'D4RKV3NOM',
  description: 'A community reading and writing platform with AI assistance, real-time messaging, stories, and custom themes.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'DVHIDEOUT',
  },
  icons: {
    icon: [
      { url: '/pwa-192x192.png?v=1.2.3', sizes: '192x192', type: 'image/png' },
      { url: '/pwa-512x512.png?v=1.2.3', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/pwa-192x192.png?v=1.2.3',
    apple: '/apple-touch-icon.png?v=1.2.3',
  },
  openGraph: {
    title: 'D4RKV3NOM',
    description: 'A community reading and writing platform with AI assistance, real-time messaging, stories, and custom themes.',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className="overflow-x-clip w-full">
      <body
        className={cn(
          "min-h-screen bg-background font-body antialiased overflow-x-clip w-full",
          inter.variable,
          spaceGrotesk.variable
        )}
      >
        <ClientRootProviders>{children}</ClientRootProviders>
      </body>
    </html>
  );
}
