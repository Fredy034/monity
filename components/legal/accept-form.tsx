'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';

import { Button } from '@/components/ui/button';
import { apiRequest } from '@/lib/api-client';
import { useI18n } from '@/lib/i18n/client';
import { usePendingAction } from '@/lib/use-pending-action';

import { LegalCheckbox } from './legal-checkbox';

export function AcceptForm({ version }: { version: string }) {
  const router = useRouter();
  const { t, withLocale, errorText } = useI18n();
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { isPending, run } = usePendingAction();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    await run(async () => {
      try {
        await apiRequest('/api/user/acceptances', { method: 'POST', body: { version } });
      } catch (reason) {
        setError(errorText(reason, t('legal.acceptFailed')));
        return;
      }
      router.replace(withLocale('/dashboard'));
      router.refresh();
    });
  }

  return (
    <form className='space-y-4' onSubmit={onSubmit}>
      <LegalCheckbox checked={checked} onChange={setChecked} />
      {error && (
        <p role='alert' className='text-sm text-negative'>
          {error}
        </p>
      )}
      <Button type='submit' variant='primary' className='w-full' disabled={isPending}>
        {t('legal.continue')}
      </Button>
    </form>
  );
}
