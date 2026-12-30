import type { EditableTransaction, TransactionAccount } from '@/components/finance/transaction-form';
import { apiJson } from '@/lib/api-client';
import { formatDateOnly } from '@/lib/finance/dates';
import { formatMoney } from '@/lib/finance/formatting';
import { exportTableToPDF, generateFilename, type PdfColumn } from '@/lib/finance/pdf-export';

const PAGE_SIZE = 200;

type TransactionsPage = {
  data?: EditableTransaction[];
  page?: { nextCursor?: string | null; hasMore?: boolean };
};

async function fetchAllTransactions(filterParams: string) {
  const transactions: EditableTransaction[] = [];
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams(filterParams);
    params.set('pageSize', String(PAGE_SIZE));
    if (cursor) params.set('cursor', cursor);
    const payload: TransactionsPage = await apiJson<TransactionsPage>(`/api/transactions?${params.toString()}`);
    transactions.push(...(payload.data ?? []));
    cursor = payload.page?.hasMore ? (payload.page.nextCursor ?? null) : null;
  } while (cursor);
  return transactions;
}

type ExportOptions = {
  filterParams: string;
  accounts: Map<string, TransactionAccount>;
  categories: Map<string, { name: string }>;
  locale: string;
  t: (key: string) => string;
};

/** Exports every transaction that matches the filters, not only those on screen. Returns how many. */
export async function exportTransactionsToPDF({ filterParams, accounts, categories, locale, t }: ExportOptions) {
  const transactions = await fetchAllTransactions(filterParams);
  if (transactions.length === 0) return 0;

  const accountName = (id: string | null | undefined) => accounts.get(id ?? '')?.name ?? '-';
  const currencyOf = (id: string | null | undefined) => accounts.get(id ?? '')?.currency ?? 'USD';
  const money = (amount: number, currency: string) => formatMoney(amount, { locale, currency });

  const columns: Array<PdfColumn<EditableTransaction>> = [
    { label: t('transactions.date'), width: 0.11, value: (tx) => formatDateOnly(tx.transaction_date, locale) },
    { label: t('transactions.type'), width: 0.12, value: (tx) => t(`transactions.${tx.type}`) },
    {
      label: t('transactions.account'),
      width: 0.2,
      value: (tx) =>
        tx.type === 'transfer'
          ? `${accountName(tx.account_id)} → ${accountName(tx.transfer_account_id)}`
          : accountName(tx.account_id),
    },
    {
      label: t('transactions.category'),
      width: 0.15,
      value: (tx) => categories.get(tx.category_id ?? '')?.name ?? '-',
    },
    { label: t('transactions.description'), width: 0.24, value: (tx) => tx.description || '-' },
    {
      label: t('transactions.amount'),
      width: 0.18,
      align: 'right',
      value: (tx) => {
        const currency = currencyOf(tx.account_id);
        if (tx.type !== 'transfer') return money(tx.type === 'expense' ? -tx.amount : tx.amount, currency);
        const destinationCurrency = currencyOf(tx.transfer_account_id);
        const sent = money(tx.amount, currency);
        return destinationCurrency === currency
          ? sent
          : `${sent} → ${money(tx.transfer_amount ?? tx.amount, destinationCurrency)}`;
      },
    },
  ];

  const netByCurrency = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== 'income' && tx.type !== 'expense') continue;
    const currency = currencyOf(tx.account_id);
    netByCurrency.set(currency, (netByCurrency.get(currency) ?? 0) + (tx.type === 'income' ? tx.amount : -tx.amount));
  }

  await exportTableToPDF({
    title: `Monity · ${t('transactions.pageTitle')}`,
    notes: [
      `${t('transactions.exportCount').replace('{count}', String(transactions.length))} · ${new Intl.DateTimeFormat(
        locale,
        { dateStyle: 'medium', timeStyle: 'short' },
      ).format(new Date())}`,
    ],
    columns,
    rows: transactions,
    totals: [...netByCurrency].map(([currency, net]) => `${t('transactions.exportNet')}: ${money(net, currency)}`),
    pageLabel: t('common.pageOf'),
    filename: generateFilename('transactions'),
  });
  return transactions.length;
}
