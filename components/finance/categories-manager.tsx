'use client';

import { useCallback, useState } from 'react';

import { DeleteConfirmDialog } from '@/components/finance/delete-confirm-dialog';
import { StyledSelect } from '@/components/finance/styled-select';
import { financeUi } from '@/components/finance/ui';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast-provider';
import { apiJson, apiRequest } from '@/lib/api-client';
import { localizeCategories } from '@/lib/i18n/category-names';
import { MAX_NAME_LENGTH } from '@/lib/finance/validation';
import { useI18n } from '@/lib/i18n/client';
import { useLoadEffect } from '@/lib/use-load-effect';
import { usePendingAction } from '@/lib/use-pending-action';

type Category = {
  id: string;
  name: string;
  type: 'income' | 'expense';
  color: string | null;
  is_system: boolean;
};

export function CategoriesManager() {
  const { t, errorText } = useI18n();
  const { addToast } = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState('');
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [color, setColor] = useState('#64748B');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [editingColor, setEditingColor] = useState('#64748B');
  const { isPending: isUpdating, run: runUpdate } = usePendingAction();
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { isPending: isDeleting, run: runDelete } = usePendingAction();
  const { isPending: isCreating, run: runCreate } = usePendingAction();

  const reportError = useCallback(
    (reason: unknown, title: string, fallback: string) => {
      const message = errorText(reason, fallback);
      setError(message);
      addToast({ title, description: message, variant: 'error' });
    },
    [addToast, errorText],
  );

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const payload = await apiJson<{ data?: Category[] }>('/api/categories');
      setCategories(localizeCategories(payload.data ?? [], t));
      setError(null);
    } catch (reason) {
      reportError(reason, t('categories.loadErrorTitle'), t('categories.loadFailed'));
    } finally {
      setIsLoading(false);
    }
  }, [reportError, t]);

  useLoadEffect(load);

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    await runCreate(async () => {
      try {
        await apiRequest('/api/categories', { method: 'POST', body: { name, type, color } });
      } catch (reason) {
        reportError(reason, t('categories.createErrorTitle'), t('categories.createFailed'));
        return;
      }

      setName('');
      addToast({ title: t('categories.createSuccessTitle'), description: t('categories.createSuccessText') });
      await load();
    });
  }

  async function onDeleteConfirm() {
    if (!deleteTarget) return;
    const target = deleteTarget;

    await runDelete(async () => {
      setDeleteError(null);
      try {
        await apiRequest(`/api/categories/${target.id}`, { method: 'DELETE' });
      } catch (reason) {
        setDeleteError(errorText(reason, t('categories.deleteFailed')));
        return;
      }

      setError(null);
      setDeleteTarget(null);
      addToast({ title: t('categories.deleteSuccessTitle'), description: t('categories.deleteSuccessText') });
      await load();
    });
  }

  function startEdit(category: Category) {
    setEditError(null);
    setEditingCategory(category);
    setEditingName(category.name);
    setEditingColor(category.color ?? '#64748B');
  }

  function cancelEdit() {
    setEditingCategory(null);
    setEditingName('');
    setEditingColor('#64748B');
  }

  async function onUpdate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingCategory) return;
    const target = editingCategory;

    await runUpdate(async () => {
      try {
        await apiRequest(`/api/categories/${target.id}`, {
          method: 'PATCH',
          body: { name: editingName, color: editingColor, type: target.type },
        });
      } catch (reason) {
        setEditError(errorText(reason, t('categories.updateFailed')));
        return;
      }

      addToast({ title: t('categories.updateSuccessTitle'), description: t('categories.updateSuccessText') });
      cancelEdit();
      await load();
    });
  }

  return (
    <div className='space-y-6'>
      <form className={`${financeUi.formCard} grid gap-3 sm:grid-cols-2 xl:grid-cols-4`} onSubmit={onCreate}>
        <Field label={t('categories.name')}>
          <input
            className={financeUi.input}
            placeholder={t('categories.namePlaceholder')}
            value={name}
            maxLength={MAX_NAME_LENGTH}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </Field>
        <Field label={t('categories.type')}>
          <StyledSelect value={type} onChange={(event) => setType(event.target.value as 'income' | 'expense')}>
            <option value='expense'>{t('dashboard.expense')}</option>
            <option value='income'>{t('dashboard.income')}</option>
          </StyledSelect>
        </Field>
        <Field label={t('categories.color')}>
          <input
            type='color'
            className='h-11 w-full cursor-pointer rounded-xl border border-line bg-surface-muted px-2'
            value={color}
            onChange={(event) => setColor(event.target.value)}
          />
        </Field>
        <div className='flex items-end'>
          <button type='submit' className={`${financeUi.primaryButton} w-full`} disabled={isCreating}>
            {isCreating ? t('common.saving') : t('categories.add')}
          </button>
        </div>
      </form>

      {error ? <p className={financeUi.errorBanner}>{error}</p> : null}

      {isLoading ? (
        <div className={financeUi.loadingWrap}>
          <span className={financeUi.spinner} />
          <span>{t('categories.loading')}</span>
        </div>
      ) : null}

      <div className='grid gap-3 sm:grid-cols-2'>
        {!isLoading && categories.length === 0 ? (
          <div className={`${financeUi.emptyState} sm:col-span-2`}>{t('categories.empty')}</div>
        ) : null}
        {categories.map((category) => (
          <article
            key={category.id}
            className={`${financeUi.listCard} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}
          >
            <div className='flex items-center gap-3'>
              <span className='h-3 w-3 rounded-full' style={{ backgroundColor: category.color ?? '#94A3B8' }} />
              <div>
                <p className='font-semibold text-content'>{category.name}</p>
                <p className='text-xs uppercase tracking-wide text-content-subtle'>
                  {category.type === 'income' ? t('dashboard.income') : t('dashboard.expense')}{' '}
                  {category.is_system ? `| ${t('categories.system')}` : `| ${t('categories.custom')}`}
                </p>
              </div>
            </div>
            {!category.is_system ? (
              <div className='flex w-full flex-col gap-2 sm:w-auto sm:flex-row'>
                <Button type='button' variant='secondary' fullWidthOnMobile onClick={() => startEdit(category)}>
                  {t('common.edit')}
                </Button>
                <Button
                  type='button'
                  variant='danger'
                  fullWidthOnMobile
                  onClick={() => setDeleteTarget(category)}
                  disabled={isDeleting}
                >
                  {t('common.delete')}
                </Button>
              </div>
            ) : null}
          </article>
        ))}
      </div>

      {editingCategory ? (
        <Dialog
          title={t('categories.editModalTitle')}
          description={t('categories.editModalSubtitle')}
          closeLabel={t('common.close')}
          onClose={cancelEdit}
          isBusy={isUpdating}
        >
          <form className='grid gap-3 sm:grid-cols-2' onSubmit={onUpdate}>
            <Field className='sm:col-span-2' label={t('categories.name')}>
              <input
                className={financeUi.input}
                value={editingName}
                data-autofocus
                maxLength={MAX_NAME_LENGTH}
                onChange={(event) => setEditingName(event.target.value)}
                required
              />
            </Field>

            <Field label={t('categories.color')}>
              <input
                type='color'
                className='h-11 w-full cursor-pointer rounded-xl border border-line bg-surface-muted px-2'
                value={editingColor}
                onChange={(event) => setEditingColor(event.target.value)}
              />
            </Field>

            <Field label={t('categories.type')}>
              <input
                className={financeUi.input}
                value={editingCategory.type === 'income' ? t('dashboard.income') : t('dashboard.expense')}
                disabled
              />
            </Field>

            {editError ? (
              <p role='alert' className={`${financeUi.errorBanner} sm:col-span-2`}>
                {editError}
              </p>
            ) : null}

            <div className='sm:col-span-2 flex flex-wrap justify-end gap-2'>
              <Button type='button' variant='secondary' onClick={cancelEdit}>
                {t('common.cancel')}
              </Button>
              <Button type='submit' variant='primary' disabled={isUpdating}>
                {isUpdating ? t('common.saving') : t('common.save')}
              </Button>
            </div>
          </form>
        </Dialog>
      ) : null}

      <DeleteConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={t('categories.deleteConfirmTitle')}
        description={t('categories.deleteConfirmDescription')}
        impact={t('categories.deleteConfirmImpact')}
        resourceLabel={t('categories.deleteConfirmResourceLabel')}
        resourceName={deleteTarget?.name ?? ''}
        confirmLabel={isDeleting ? t('categories.deleteInProgress') : t('categories.deleteConfirmAction')}
        cancelLabel={t('common.cancel')}
        closeLabel={t('common.close')}
        isSubmitting={isDeleting}
        error={deleteError}
        onCancel={() => {
          setDeleteError(null);
          setDeleteTarget(null);
        }}
        onConfirm={onDeleteConfirm}
      />
    </div>
  );
}
