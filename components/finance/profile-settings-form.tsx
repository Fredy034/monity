'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { ChangePasswordForm } from '@/components/finance/change-password-form';
import { PrivacyControls } from '@/components/finance/privacy-controls';
import { financeUi } from '@/components/finance/ui';
import { Field } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast-provider';
import { apiJson } from '@/lib/api-client';
import { useI18n } from '@/lib/i18n/client';
import Image from 'next/image';

type ProfileSettingsFormProps = {
  initialDisplayName: string;
  initialEmail: string;
  avatarUrl?: string | null;
  hasEmailDelivery: boolean;
};

function getInitials(name: string, fallbackEmail: string) {
  const source = name.trim() || fallbackEmail;
  const words = source.replace(/@.*/, '').split(/\s+/).filter(Boolean);

  if (words.length === 0) return 'U';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase();
}

export function ProfileSettingsForm({
  initialDisplayName,
  initialEmail,
  avatarUrl = null,
  hasEmailDelivery,
}: ProfileSettingsFormProps) {
  const router = useRouter();
  const { addToast } = useToast();
  const { t, errorText } = useI18n();
  const [isPending, startTransition] = useTransition();
  const [displayName, setDisplayName] = useState(initialDisplayName);

  const [savedDisplayName, setSavedDisplayName] = useState(initialDisplayName);

  // A refresh can bring another saved name.
  if (savedDisplayName !== initialDisplayName) {
    setSavedDisplayName(initialDisplayName);
    setDisplayName(initialDisplayName);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmed = displayName.trim().replace(/\s+/g, ' ');

    if (!trimmed || trimmed.length > 80) {
      addToast({
        title: t('profile.invalidNameTitle'),
        description: t('profile.invalidNameText'),
        variant: 'error',
      });
      return;
    }

    startTransition(async () => {
      let payload: { profile?: { display_name?: string | null } };
      try {
        payload = await apiJson('/api/user/me', { method: 'PATCH', body: { displayName: trimmed } });
      } catch (reason) {
        addToast({
          title: t('profile.updateFailedTitle'),
          description: errorText(reason, t('profile.updateFailedText')),
          variant: 'error',
        });
        return;
      }

      const updatedName = payload.profile?.display_name ?? trimmed;
      setDisplayName(updatedName);
      addToast({ title: t('profile.updatedTitle'), description: t('profile.updatedText') });
      router.refresh();
    });
  }

  const initials = getInitials(displayName, initialEmail);

  return (
    <div className='grid items-start gap-6 lg:grid-cols-[1fr_320px]'>
      <div className='space-y-6'>
        <section className={financeUi.formCard}>
          <div className='flex items-start justify-between gap-4 border-b border-line pb-4'>
            <div>
              <h2 className='text-lg font-semibold text-content'>{t('profile.detailsTitle')}</h2>
              <p className='mt-1 text-sm text-content-muted'>{t('profile.detailsText')}</p>
            </div>
            <div className='hidden rounded-2xl border border-line bg-surface-muted p-2 sm:block'>
              <div className='flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl bg-emerald-100 text-sm font-semibold text-emerald-700'>
                {avatarUrl ? (
                  <Image
                    alt={t('profile.accountLabel')}
                    className='h-full w-full object-cover'
                    src={avatarUrl}
                    width={48}
                    height={48}
                  />
                ) : (
                  initials
                )}
              </div>
            </div>
          </div>

          <form className='mt-4 space-y-4' onSubmit={onSubmit}>
            <Field label={t('profile.displayName')}>
              <input
                className={financeUi.input}
                maxLength={80}
                minLength={1}
                name='displayName'
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder={t('profile.displayNamePlaceholder')}
                value={displayName}
                required
              />
            </Field>

            <Field label={t('profile.email')} help={t('profile.emailHint')}>
              <input
                className={`${financeUi.input} cursor-not-allowed bg-surface-muted text-content-muted`}
                value={initialEmail}
                readOnly
              />
            </Field>

            <div className='flex flex-col gap-2 sm:flex-row sm:justify-end'>
              <button type='button' className={financeUi.secondaryButton} onClick={() => router.back()}>
                {t('common.cancel')}
              </button>
              <button type='submit' className={financeUi.primaryButton} disabled={isPending}>
                {isPending ? t('profile.saving') : t('profile.saveChanges')}
              </button>
            </div>
          </form>
        </section>
        <ChangePasswordForm hasEmailDelivery={hasEmailDelivery} />
        <PrivacyControls email={initialEmail} />
      </div>

      <aside className='space-y-4'>
        <div className={financeUi.panelSoft}>
          <p className={financeUi.sectionTitle}>{t('profile.currentIdentity')}</p>
          <div className='mt-3 flex items-center gap-3'>
            <div className='flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl bg-emerald-100 text-sm font-semibold text-emerald-700'>
              {avatarUrl ? (
                <Image
                  alt={t('profile.accountLabel')}
                  className='h-full w-full object-cover'
                  src={avatarUrl}
                  width={44}
                  height={44}
                />
              ) : (
                initials
              )}
            </div>
            <div className='min-w-0'>
              <p className='truncate text-sm font-semibold text-content'>{displayName || t('profile.yourAccount')}</p>
              <p className='truncate text-xs text-content-subtle'>{initialEmail}</p>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
