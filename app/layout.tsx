import { Analytics } from '@/components/analytics';
import { ToastProvider } from '@/components/ui/toast-provider';
import { FinancialPrivacyProvider } from '@/components/finance/financial-privacy-provider';
import { LegalFooter } from '@/components/legal/legal-footer';
import { getRequestLocale, getServerTranslator } from '@/lib/i18n/server';
import { ThemeProvider } from '@/lib/theme/theme-provider';
import { THEME_SCRIPT } from '@/lib/theme/theme-script';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslator();

  return {
    title: 'Monity',
    description: t('home.subheading'),
    icons: {
      icon: '/monity-icon.png',
      shortcut: '/monity-icon.png',
      apple: '/monity-icon.png',
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getRequestLocale();
  const nonce = (await headers()).get('x-nonce') ?? undefined;

  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* The browser hides the nonce from the page, so React would see a difference. */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className='flex min-h-full flex-col bg-canvas text-content'>
        <ThemeProvider>
          <FinancialPrivacyProvider>
            <ToastProvider>
              {children}
              <LegalFooter />
            </ToastProvider>
          </FinancialPrivacyProvider>
        </ThemeProvider>
        {/* The script only exists on Vercel. */}
        {process.env.VERCEL ? <Analytics /> : null}
      </body>
    </html>
  );
}
