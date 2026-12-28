export const TRANSACTION_CSV_HEADERS = [
  'date',
  'type',
  'account',
  'category',
  'amount',
  'description',
  'destination_account',
  'destination_amount',
] as const;

export type CsvTransactionRow = {
  line: number;
  columnCount: number;
  date: string;
  type: string;
  account: string;
  category: string;
  amount: string;
  description: string;
  destinationAccount: string;
  destinationAmount: string;
};

export function parseCsvRows(input: string) {
  const source = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let quoteClosed = false;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
        quoteClosed = true;
      } else {
        field += character;
      }
      continue;
    }

    if (quoteClosed && character !== ',' && character !== '\n' && character !== '\r') {
      return { ok: false as const, message: 'invalid_quote', rows: [] as string[][] };
    }
    if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === '"') {
      return { ok: false as const, message: 'invalid_quote', rows: [] as string[][] };
    } else if (character === ',') {
      row.push(field);
      field = '';
      quoteClosed = false;
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && source[index + 1] === '\n') index += 1;
      row.push(field);
      if (row.some((value) => value.trim() !== '')) rows.push(row);
      row = [];
      field = '';
      quoteClosed = false;
    } else {
      field += character;
      quoteClosed = false;
    }
  }

  if (quoted) return { ok: false as const, message: 'unclosed_quote', rows: [] as string[][] };
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((value) => value.trim() !== '')) rows.push(row);
  }
  return { ok: true as const, rows };
}

export function parseTransactionCsv(input: string) {
  const parsed = parseCsvRows(input);
  if (!parsed.ok) return { ok: false as const, error: parsed.message, rows: [] as CsvTransactionRow[] };
  const [headers, ...rows] = parsed.rows;
  if (!headers || headers.length !== TRANSACTION_CSV_HEADERS.length ||
    headers.some((header, index) => header !== TRANSACTION_CSV_HEADERS[index])) {
    return { ok: false as const, error: 'invalid_headers', rows: [] as CsvTransactionRow[] };
  }

  return {
    ok: true as const,
    error: null,
    rows: rows.map((values, index) => ({
      line: index + 2,
      columnCount: values.length,
      date: values[0] ?? '',
      type: values[1] ?? '',
      account: values[2] ?? '',
      category: values[3] ?? '',
      amount: values[4] ?? '',
      description: values[5] ?? '',
      destinationAccount: values[6] ?? '',
      destinationAmount: values[7] ?? '',
    })),
  };
}

function quoteCsv(value: unknown, protectFormula = false) {
  let text = value === null || value === undefined ? '' : String(value);
  if (protectFormula && /^[\s]*[=+@-]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function serializeTransactionCsv(rows: Array<Record<(typeof TRANSACTION_CSV_HEADERS)[number], unknown>>) {
  const lines = [TRANSACTION_CSV_HEADERS.join(',')];
  for (const row of rows) {
    lines.push(TRANSACTION_CSV_HEADERS.map((key) => quoteCsv(row[key], key === 'account' || key === 'category' || key === 'description' || key === 'destination_account')).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function transactionCsvTemplate() {
  return `\uFEFF${TRANSACTION_CSV_HEADERS.join(',')}\r\n`;
}
