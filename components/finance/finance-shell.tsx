'use client';

import { useI18n } from '@/lib/i18n/client';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { SidebarAccountSection } from '@/components/finance/sidebar-account-section';
import { FinanceReminders } from '@/components/finance/finance-reminders';
import { SessionExpiredNotice } from '@/components/finance/session-expired-notice';
import { financeUi } from '@/components/finance/ui';
import { LanguageSwitcher } from '@/components/i18n/language-switcher';
import { ThemeToggle } from '@/components/i18n/theme-toggle';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';

type FinanceShellAccount = {
  email?: string;
  displayName?: string | null;
  avatarUrl?: string | null;
};

const links = [
  { href: '/dashboard', key: 'nav.dashboard' },
  { href: '/transactions', key: 'nav.transactions' },
  { href: '/accounts', key: 'nav.accounts' },
  { href: '/investments', key: 'nav.investments' },
  { href: '/recurring-expenses', key: 'nav.recurring' },
  { href: '/categories', key: 'nav.categories' },
  { href: '/budgets', key: 'nav.budgets' },
] as const;

export function FinanceShell({
  title,
  subtitle,
  actions,
  children,
  account,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  account?: FinanceShellAccount;
}) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const { t, withLocale } = useI18n();
  const pathname = usePathname();

  function closeSidebar() {
    setIsSidebarOpen(false);
  }

  function isActive(href: string) {
    return pathname === href || pathname.endsWith(href);
  }

  return (
    <main className={financeUi.shellBackground}>
      <div className='mx-auto w-full max-w-7xl'>
        <section className={`${financeUi.panel} min-w-0`}>
          <div className='flex min-w-0 items-center justify-between gap-2 border-b border-line pb-4 sm:gap-4'>
            <div className='flex shrink-0 items-center'>
              <Image
                src='/monity-icon.png'
                alt={t('common.appName')}
                width={40}
                height={40}
                priority
                className='h-10 w-10 object-contain sm:hidden dark:brightness-0 dark:invert'
              />
              <Image
                src='/monity-logo_black.png'
                alt={t('common.appName')}
                width={180}
                height={24}
                priority
                className='hidden h-auto w-36 sm:block dark:brightness-0 dark:invert'
              />
            </div>
            <div className='flex min-w-0 items-center gap-2'>
              <div className='hidden items-center gap-2 lg:flex'>
                <LanguageSwitcher />
                <ThemeToggle />
              </div>
              <FinanceReminders />
              <Button className='lg:hidden' aria-haspopup='dialog' onClick={() => setIsSidebarOpen(true)}>
                {t('common.menu')}
              </Button>
              <div className='hidden lg:block'>
                <SidebarAccountSection
                  email={account?.email}
                  displayName={account?.displayName}
                  avatarUrl={account?.avatarUrl}
                  variant='header'
                />
              </div>
            </div>
          </div>

          <nav className='hidden items-center gap-1 overflow-x-auto border-b border-line py-2 lg:flex'>
            {links.map((item) => (
              <Link
                key={item.href}
                href={withLocale(item.href)}
                onClick={closeSidebar}
                aria-current={isActive(item.href) ? 'page' : undefined}
                className={`whitespace-nowrap rounded-lg border px-3 py-2 text-sm font-medium transition ${
                  isActive(item.href)
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:border-emerald-400 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-transparent text-content-muted hover:bg-surface-muted hover:text-content'
                }`}
              >
                {t(item.key)}
              </Link>
            ))}
          </nav>

          <header className='mb-6 mt-5 flex flex-wrap items-start justify-between gap-4'>
            <div>
              <h1 className='text-2xl font-semibold tracking-tight text-content sm:text-3xl'>{title}</h1>
              {subtitle ? <p className='mt-2 text-sm text-content-muted'>{subtitle}</p> : null}
            </div>
            <div className='flex w-full flex-wrap items-center gap-1 sm:w-auto sm:justify-end'>
              {actions ? <div>{actions}</div> : null}
            </div>
          </header>

          <SessionExpiredNotice />
          {children}
        </section>
      </div>

      {isSidebarOpen ? (
        <Modal
          label={t('common.menu')}
          onClose={closeSidebar}
          className='m-0 h-dvh max-h-none w-[min(86vw,320px)] max-w-none border-r lg:hidden'
        >
          <div className='flex min-h-full flex-col p-4'>
            <div className='mb-2 flex items-center justify-between'>
              <Image
                src='/monity-logo_black.png'
                alt={t('common.appName')}
                width={156}
                height={42}
                priority
                className='h-auto w-32 dark:brightness-0 dark:invert'
              />
              <Button onClick={closeSidebar}>{t('common.close')}</Button>
            </div>

            <nav className='mt-1 mb-4 flex flex-col gap-1'>
              {links.map((item) => (
                <Link
                  key={item.href}
                  href={withLocale(item.href)}
                  onClick={closeSidebar}
                  aria-current={isActive(item.href) ? 'page' : undefined}
                  className={`flex min-h-11 items-center rounded-xl border px-3 text-sm font-medium transition ${
                    isActive(item.href)
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:border-emerald-400 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'border-transparent text-content-muted hover:bg-surface-muted hover:text-content'
                  }`}
                >
                  {t(item.key)}
                </Link>
              ))}
            </nav>

            <div className='mb-4 flex items-center justify-between gap-2'>
              <LanguageSwitcher />
              <ThemeToggle />
            </div>

            <SidebarAccountSection
              email={account?.email}
              displayName={account?.displayName}
              avatarUrl={account?.avatarUrl}
            />
          </div>
        </Modal>
      ) : null}
    </main>
  );
}
