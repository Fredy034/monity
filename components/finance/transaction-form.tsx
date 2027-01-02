'use client';

import { type FormEvent, type Ref, useState } from 'react';

import { StyledSelect } from '@/components/finance/styled-select';
import { financeUi } from '@/components/finance/ui';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast-provider';
import { apiRequest } from '@/lib/api-client';
import { localDateOnly } from '@/lib/finance/dates';
import { MAX_DESCRIPTION_LENGTH } from '@/lib/finance/validation';
import { useI18n } from '@/lib/i18n/client';
import { usePendingAction } from '@/lib/use-pending-action';

export type TransactionType = 'income' | 'expense' | 'transfer' | 'adjustment';
export type TransactionAccount = { id: string; name: string; currency: string; is_active: boolean };
export type TransactionCategory = {
  id: string;
  name: string;
  type: 'income' | 'expense';
  color: string | null;
  is_system: boolean;
};
export type EditableTransaction = {
  id: string;
  account_id: string;
  category_id: string | null;
  transfer_account_id?: string | null;
  transfer_amount?: number | null;
  type: TransactionType;
  amount: number;
  description: string | null;
  transaction_date: string;
  /** Set on the movements of a CDT, which change only in Investments. */
  investment_id?: string | null;
};

type TransactionFormProps = {
  /** Archived accounts are offered only when the transaction already uses them. */
  accounts: TransactionAccount[];
  categories: TransactionCategory[];
  /** Fills the form to correct this transaction. Its type and account stay fixed. */
  transaction?: EditableTransaction;
  /** Runs once the transaction is saved. The button stays busy until it ends. */
  onSaved: () => void | Promise<void>;
  onCancel?: () => void;
  formRef?: Ref<HTMLFormElement>;
  className?: string;
};

const TYPES: Array<{ value: TransactionType; label: string }> = [
  { value: 'expense', label: 'transactions.expense' },
  { value: 'income', label: 'transactions.income' },
  { value: 'transfer', label: 'transactions.transfer' },
  { value: 'adjustment', label: 'transactions.adjustment' },
];

/** The only form that adds or corrects a transaction. A failed save keeps what was typed. */
export function TransactionForm({
  accounts,
  categories,
  transaction,
  onSaved,
  onCancel,
  formRef,
  className = '',
}: TransactionFormProps) {
  const { t, errorText } = useI18n();
  const { addToast } = useToast();
  const { isPending, run } = usePendingAction();
  const [error, setError] = useState<string | null>(null);
  const [type, setType] = useState<TransactionType>(transaction?.type ?? 'expense');
  const [accountId, setAccountId] = useState(transaction?.account_id ?? '');
  const [categoryId, setCategoryId] = useState(transaction?.category_id ?? '');
  const [amount, setAmount] = useState(String(transaction?.amount ?? 0));
  const [destinationId, setDestinationId] = useState(transaction?.transfer_account_id ?? '');
  const [destinationAmount, setDestinationAmount] = useState(String(transaction?.transfer_amount ?? 0));
  const [description, setDescription] = useState(transaction?.description ?? '');
  const [transactionDate, setTransactionDate] = useState(() => transaction?.transaction_date ?? localDateOnly());

  const isTransfer = type === 'transfer';
  const isAdjustment = type === 'adjustment';
  const activeAccounts = accounts.filter((account) => account.is_active);
  const sourceId = accountId || activeAccounts[0]?.id || '';
  const destinations = accounts.filter(
    (account) => account.id !== sourceId && (account.is_active || account.id === transaction?.transfer_account_id),
  );
  const availableCategories = categories.filter((category) => category.type === type);
  const selectedCategoryId = categoryId || availableCategories[0]?.id || '';
  const currencyOf = (id: string) => accounts.find((account) => account.id === id)?.currency;
  const isSameCurrency = Boolean(destinationId) && currencyOf(sourceId) === currencyOf(destinationId);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsedAmount = Number(amount);
    if (!sourceId) return setError(t('transactions.accountRequired'));
    if (!isTransfer && !isAdjustment && !selectedCategoryId) return setError(t('transactions.categoryRequired'));
    if (!Number.isFinite(parsedAmount) || parsedAmount === 0 || (!isAdjustment && parsedAmount < 0)) {
      return setError(t('transactions.invalidAmount'));
    }

    await run(async () => {
      try {
        await apiRequest(transaction ? `/api/transactions/${transaction.id}` : '/api/transactions', {
          method: transaction ? 'PATCH' : 'POST',
          body: {
            type,
            accountId: sourceId,
            amount: parsedAmount,
            description,
            transactionDate,
            ...(isTransfer
              ? {
                  transferAccountId: destinationId,
                  transferAmount: isSameCurrency ? parsedAmount : Number(destinationAmount),
                }
              : {}),
            ...(!isTransfer && !isAdjustment ? { categoryId: selectedCategoryId } : {}),
          },
        });
      } catch (reason) {
        setError(errorText(reason, t(transaction ? 'transactions.updateFailed' : 'transactions.createFailed')));
        return;
      }

      addToast(
        transaction
          ? { title: t('transactions.updateSuccessTitle'), description: t('transactions.updateSuccessText') }
          : { title: t('transactions.createSuccessTitle'), description: t('transactions.createSuccessText') },
      );
      if (!transaction) {
        // Type, account and date stay: people often add several transactions in a row.
        setCategoryId('');
        setAmount('0');
        setDestinationAmount('0');
        setDescription('');
      }
      await onSaved();
    });
  }

  return (
    <form
      ref={formRef}
      className={`grid gap-3 sm:grid-cols-2 ${transaction ? '' : 'xl:grid-cols-4'} ${className}`}
      onSubmit={onSubmit}
    >
      {transaction ? null : (
        <>
          <Field label={t('transactions.type')}>
            <StyledSelect
              value={type}
              onChange={(event) => {
                setType(event.target.value as TransactionType);
                setCategoryId('');
              }}
            >
              {TYPES.map((item) => (
                <option key={item.value} value={item.value}>
                  {t(item.label)}
                </option>
              ))}
            </StyledSelect>
          </Field>
          <Field label={t('transactions.account')}>
            <StyledSelect
              value={sourceId}
              onChange={(event) => {
                setAccountId(event.target.value);
                if (event.target.value === destinationId) setDestinationId('');
              }}
              required
            >
              {activeAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name} · {account.currency}
                </option>
              ))}
            </StyledSelect>
          </Field>
        </>
      )}

      {isTransfer ? (
        <Field label={t('transactions.destinationAccount')}>
          <StyledSelect value={destinationId} onChange={(event) => setDestinationId(event.target.value)} required>
            <option value=''>{t('transactions.selectDestinationAccount')}</option>
            {destinations.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name} · {account.currency}
              </option>
            ))}
          </StyledSelect>
        </Field>
      ) : null}
      {!isTransfer && !isAdjustment ? (
        <Field label={t('transactions.category')}>
          <StyledSelect value={selectedCategoryId} onChange={(event) => setCategoryId(event.target.value)} required>
            {availableCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </StyledSelect>
        </Field>
      ) : null}

      <Field label={t('transactions.amount')} help={isAdjustment ? t('transactions.adjustmentHint') : undefined}>
        <input
          type='number'
          step='0.01'
          min={isAdjustment ? undefined : '0.01'}
          className={financeUi.input}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          onFocus={() => {
            if (amount === '0') setAmount('');
          }}
          required
        />
      </Field>
      {isTransfer && destinationId && !isSameCurrency ? (
        <Field label={`${t('transactions.destinationAmount')} (${currencyOf(destinationId) ?? ''})`}>
          <input
            type='number'
            step='0.01'
            min='0.01'
            className={financeUi.input}
            value={destinationAmount}
            onChange={(event) => setDestinationAmount(event.target.value)}
            onFocus={() => {
              if (destinationAmount === '0') setDestinationAmount('');
            }}
            required
          />
        </Field>
      ) : null}

      <Field label={t('transactions.date')}>
        <input
          type='date'
          className={financeUi.input}
          value={transactionDate}
          onChange={(event) => setTransactionDate(event.target.value)}
          required
        />
      </Field>
      <Field className='sm:col-span-2' label={t('transactions.description')}>
        <input
          className={financeUi.input}
          placeholder={t(isAdjustment ? 'transactions.adjustmentPlaceholder' : 'transactions.descriptionPlaceholder')}
          required={isAdjustment}
          value={description}
          maxLength={MAX_DESCRIPTION_LENGTH}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>

      {error ? (
        <p role='alert' className={`${financeUi.errorBanner} col-span-full`}>
          {error}
        </p>
      ) : null}
      <div className='col-span-full flex flex-wrap justify-end gap-2'>
        {onCancel ? <Button onClick={onCancel}>{t('common.cancel')}</Button> : null}
        <Button type='submit' variant='primary' disabled={isPending} className={transaction ? '' : 'w-full sm:w-auto'}>
          {isPending ? t('common.saving') : t(transaction ? 'common.save' : 'transactions.add')}
        </Button>
      </div>
    </form>
  );
}
