'use client';

import { useState } from 'react';

import { useFinancialPrivacy } from '@/components/finance/financial-privacy-provider';
import type { TransactionAccount, TransactionCategory } from '@/components/finance/transaction-form';
import { financeUi } from '@/components/finance/ui';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast-provider';
import { apiJson, apiRequest } from '@/lib/api-client';
import { displayFinancialValue } from '@/lib/finance/formatting';
import { transactionCsvTemplate } from '@/lib/finance/transaction-csv';
import { exportTransactionsToPDF } from '@/lib/finance/transaction-export';
import { useI18n } from '@/lib/i18n/client';

type CsvPreview = {
  action: 'preview' | 'commit';
  total: number;
  valid: number;
  invalid: number;
  duplicates: number;
  imported: number;
  rows: Array<{ line: number; values: Record<string, string>; errors: string[]; duplicate: boolean }>;
};

type TransactionTransferPanelProps = {
  /** Query string of the active filters. Both exports use it. */
  filterParams: string;
  accounts: Map<string, TransactionAccount>;
  categories: Map<string, TransactionCategory>;
  onImported: () => Promise<void>;
};

function downloadTextFile(content: string, filename: string, mimeType: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Exports to CSV and PDF, and imports from CSV with a preview. */
export function TransactionTransferPanel({
  filterParams,
  accounts,
  categories,
  onImported,
}: TransactionTransferPanelProps) {
  const { t, locale, errorText } = useI18n();
  const { shouldMask } = useFinancialPrivacy();
  const { addToast } = useToast();
  const [csvText, setCsvText] = useState('');
  const [csvPreview, setCsvPreview] = useState<CsvPreview | null>(null);
  const [isCsvBusy, setIsCsvBusy] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  async function handleExport() {
    setIsExporting(true);
    try {
      const count = await exportTransactionsToPDF({ filterParams, accounts, categories, locale, t });
      addToast(
        count
          ? { title: t('transactions.exportSuccessTitle'), description: t('transactions.exportSuccessDescription') }
          : {
              title: t('transactions.exportEmptyTitle'),
              description: t('transactions.exportEmptyDescription'),
              variant: 'error',
            },
      );
    } catch (reason) {
      addToast({
        title: t('transactions.exportErrorTitle'),
        description: errorText(reason, t('transactions.exportErrorDescription')),
        variant: 'error',
      });
    } finally {
      setIsExporting(false);
    }
  }

  function downloadTemplate() {
    downloadTextFile(transactionCsvTemplate(), 'monity-transactions-template.csv', 'text/csv;charset=utf-8');
  }

  async function handleCsvExport() {
    setIsCsvBusy(true);
    try {
      const response = await apiRequest(`/api/transactions/export?${filterParams}`);
      downloadTextFile(await response.text(), 'monity-transactions.csv', 'text/csv;charset=utf-8');
      addToast({ title: t('transactions.csvExportSuccessTitle'), description: t('transactions.csvExportSuccessText') });
    } catch (exportError) {
      addToast({
        title: t('transactions.csvExportFailed'),
        description: errorText(exportError, t('transactions.csvExportFailed')),
        variant: 'error',
      });
    } finally {
      setIsCsvBusy(false);
    }
  }

  async function previewCsv(file: File) {
    setIsCsvBusy(true);
    setCsvPreview(null);
    try {
      const text = await file.text();
      setCsvText(text);
      const payload = await apiJson<{ data: CsvPreview }>('/api/transactions/import', {
        method: 'POST',
        body: { csv: text, action: 'preview' },
      });
      setCsvPreview(payload.data);
    } catch (previewError) {
      addToast({
        title: t('transactions.csvImportFailed'),
        description: errorText(previewError, t('transactions.csvImportFailed')),
        variant: 'error',
      });
    } finally {
      setIsCsvBusy(false);
    }
  }

  async function commitCsvImport() {
    if (!csvText || !csvPreview || csvPreview.invalid > 0 || isCsvBusy) return;
    setIsCsvBusy(true);
    try {
      const payload = await apiJson<{ data: CsvPreview }>('/api/transactions/import', {
        method: 'POST',
        body: { csv: csvText, action: 'commit' },
      });
      const result = payload.data;
      setCsvPreview(result);
      setCsvText('');
      addToast({
        title: t('transactions.csvImportSuccessTitle'),
        description: t('transactions.csvImportedCount').replace('{count}', String(result.imported)),
      });
      await onImported();
    } catch (commitError) {
      addToast({
        title: t('transactions.csvImportFailed'),
        description: errorText(commitError, t('transactions.csvImportFailed')),
        variant: 'error',
      });
    } finally {
      setIsCsvBusy(false);
    }
  }

  function downloadCsvErrorReport() {
    if (!csvPreview) return;
    const escape = (value: string) => {
      const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const lines = [
      [
        'row',
        'error',
        'date',
        'type',
        'account',
        'category',
        'amount',
        'description',
        'destination_account',
        'destination_amount',
      ].join(','),
      ...csvPreview.rows
        .filter((row) => row.errors.length)
        .map((row) =>
          [
            String(row.line),
            row.errors.map((errorCode) => t(`transactions.csvError_${errorCode}`)).join('; '),
            ...Object.values(row.values),
          ]
            .map(escape)
            .join(','),
        ),
    ];
    downloadTextFile(`\uFEFF${lines.join('\r\n')}`, 'monity-transactions-errors.csv', 'text/csv;charset=utf-8');
  }

  return (
    <div className='mt-4 space-y-4 border-t border-line pt-4'>
      <div>
        <h3 className='font-semibold'>{t('transactions.exportHeading')}</h3>
        <p className='mt-1 text-sm text-content-muted'>{t('transactions.exportHelp')}</p>
        <div className='mt-3 flex flex-wrap gap-2'>
          <Button onClick={handleCsvExport} disabled={isCsvBusy}>
            {t('transactions.exportCSV')}
          </Button>
          <Button onClick={handleExport} disabled={isExporting}>
            {isExporting ? t('transactions.exporting') : t('transactions.exportPDF')}
          </Button>
        </div>
      </div>
      <div className='border-t border-line pt-4'>
        <h3 className='font-semibold'>{t('transactions.importHeading')}</h3>
        <p className='mt-1 text-sm text-content-muted'>{t('transactions.csvTemplateHelp')}</p>
      </div>
      <div className='flex flex-wrap gap-2'>
        <Button type='button' variant='secondary' onClick={downloadTemplate}>
          {t('transactions.downloadTemplate')}
        </Button>
        <label
          className={`${financeUi.secondaryButton} cursor-pointer focus-within:ring-4 focus-within:ring-action/30`}
        >
          {isCsvBusy ? t('transactions.csvChecking') : t('transactions.chooseCsv')}
          <input
            type='file'
            accept='.csv,text/csv'
            className='sr-only'
            disabled={isCsvBusy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void previewCsv(file);
              event.currentTarget.value = '';
            }}
          />
        </label>
      </div>
      {csvPreview ? (
        <div className='space-y-3' aria-live='polite'>
          <p className='text-sm text-content-muted'>
            {t('transactions.csvPreviewSummary')
              .replace('{total}', String(csvPreview.total))
              .replace('{valid}', String(csvPreview.valid))
              .replace('{invalid}', String(csvPreview.invalid))
              .replace('{duplicates}', String(csvPreview.duplicates))}
          </p>
          {csvPreview.rows.some((row) => row.errors.length) ? (
            <Button type='button' variant='secondary' onClick={downloadCsvErrorReport}>
              {t('transactions.downloadErrorReport')}
            </Button>
          ) : null}
          <div className='max-h-80 overflow-auto rounded-xl border border-line'>
            <table className='min-w-full text-left text-sm'>
              <thead className='sticky top-0 bg-surface-muted'>
                <tr>
                  <th className='p-2'>{t('transactions.csvRow')}</th>
                  <th className='p-2'>{t('transactions.date')}</th>
                  <th className='p-2'>{t('transactions.type')}</th>
                  <th className='p-2'>{t('transactions.account')}</th>
                  <th className='p-2'>{t('transactions.amount')}</th>
                  <th className='p-2'>{t('transactions.csvStatus')}</th>
                </tr>
              </thead>
              <tbody>
                {csvPreview.rows.slice(0, 100).map((row) => (
                  <tr key={row.line} className='border-t border-line'>
                    <td className='p-2'>{row.line}</td>
                    <td className='p-2'>{row.values.date}</td>
                    <td className='p-2'>{row.values.type}</td>
                    <td className='p-2'>{row.values.account}</td>
                    <td className='p-2'>{displayFinancialValue(row.values.amount, shouldMask)}</td>
                    <td className='p-2'>
                      {row.errors.length
                        ? row.errors.map((code) => t(`transactions.csvError_${code}`)).join(', ')
                        : row.duplicate
                          ? t('transactions.csvDuplicate')
                          : t('transactions.csvReady')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {csvPreview.invalid === 0 && csvPreview.action === 'preview' ? (
            <Button
              type='button'
              variant='primary'
              onClick={commitCsvImport}
              disabled={isCsvBusy || csvPreview.valid === csvPreview.duplicates}
            >
              {isCsvBusy ? t('transactions.csvImporting') : t('transactions.importCsv')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
