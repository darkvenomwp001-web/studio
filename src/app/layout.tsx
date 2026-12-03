import type { Metadata, Viewport } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';
import './globals.css';
import { cn } from '@/lib/utils';
import ClientRootProviders from '@/components/layout/ClientRootProviders';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-space-grotesk' });

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'D4RKV3NOM',
  description: 'A community reading and writing platform with AI assistance, real-time messaging, stories, and custom themes.',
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
