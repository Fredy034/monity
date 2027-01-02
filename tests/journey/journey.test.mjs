import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

const { JOURNEY_APP_URL, JOURNEY_SUPABASE_URL, JOURNEY_DB_CONTAINER, JOURNEY_CRON_SECRET } = process.env;
assert.ok(JOURNEY_APP_URL, 'Start this test with pnpm test:journey.');

const PASSWORD = 'Journey-1234567';
const now = new Date();
const today = now.toISOString().slice(0, 10);
const dashboardPath = `/dashboard?year=${now.getUTCFullYear()}&month=${now.getUTCMonth() + 1}`;

/** Signs a new person up and returns their calls to the Monity API and to Supabase. */
async function signUp(email) {
  const response = await fetch(`${JOURNEY_APP_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD, name: 'Persona Ficticia', legalVersion: 'journey-1' }),
  });
  assert.equal(response.status, 201, await response.text());
  const cookie = response.headers
    .getSetCookie()
    .map((item) => item.split(';')[0])
    .join('; ');

  const token = await fetch(`${JOURNEY_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  }).then((result) => result.json());

  return {
    userId: token.user.id,
    cookie,
    async api(path, method = 'GET', body) {
      const result = await fetch(`${JOURNEY_APP_URL}/api${path}`, {
        method,
        headers: { cookie, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      });
      return { status: result.status, ...(await result.json()) };
    },
    async supabase(path, method = 'GET', body) {
      const result = await fetch(`${JOURNEY_SUPABASE_URL}/rest/v1${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token.access_token}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: body && JSON.stringify(body),
      });
      return { status: result.status, data: await result.json() };
    },
  };
}

function sql(text) {
  const command = ['exec', JOURNEY_DB_CONTAINER, 'psql', '-qtA', '-U', 'postgres', '-d', 'postgres', '-c', text];
  return execFileSync('docker', command, { encoding: 'utf8' }).trim();
}

test('from sign-up to a correct balance', async (t) => {
  const ana = await signUp('ana@example.com');
  const luz = await signUp('luz@example.com');
  let account;

  await t.test('the dashboard of a new person is empty, not an error', async () => {
    const dashboard = await ana.api(dashboardPath);
    assert.equal(dashboard.status, 200);
    assert.deepEqual(dashboard.data.accounts, []);
  });

  await t.test('transactions change the balance, the totals and the chart', async () => {
    const created = await ana.api('/accounts', 'POST', { name: 'Banco', type: 'bank', currency: 'EUR', initialBalance: 500 });
    assert.equal(created.status, 201);
    account = created.data;

    const categories = (await ana.api('/categories')).data;
    for (const [type, amount] of [['income', 200], ['expense', 35.5]]) {
      const saved = await ana.api('/transactions', 'POST', {
        type,
        amount,
        accountId: account.id,
        categoryId: categories.find((item) => item.type === type).id,
        transactionDate: today,
        description: 'Movimiento ficticio',
      });
      assert.equal(saved.status, 201);
    }

    assert.equal((await ana.api('/accounts')).data[0].current_balance, 664.5);
    const { totals, charts } = (await ana.api(dashboardPath)).data;
    assert.deepEqual(totals, { total_balance: 664.5, month_income: 200, month_expense: 35.5, month_net: 164.5 });
    assert.equal(charts.monthly_cash_flow.at(-1).cumulative_balance, 664.5);
  });

  await t.test('nobody else can read or change them', async () => {
    assert.deepEqual((await luz.api('/accounts')).data, []);
    assert.deepEqual((await luz.api('/transactions')).data, []);
    const renamed = await luz.api(`/accounts/${account.id}`, 'PATCH', { ...account, name: 'Ajena', initialBalance: 0 });
    assert.equal(renamed.status, 404);

    // Without the app in between, the database policies are what protects the data.
    for (const table of ['accounts', 'transactions', 'user_profiles']) {
      const rows = await luz.supabase(`/${table}?user_id=eq.${ana.userId}`);
      assert.deepEqual(rows, { status: 200, data: [] }, table);
    }
    assert.deepEqual((await luz.supabase('/rpc/finance_monthly_movements', 'POST', {})).data, []);
    const forged = await luz.supabase('/accounts', 'POST', { user_id: ana.userId, name: 'Ajena', type: 'bank', currency: 'EUR' });
    assert.equal(forged.status, 403);
    const anonymous = await fetch(`${JOURNEY_SUPABASE_URL}/rest/v1/rpc/finance_monthly_movements`, { method: 'POST' });
    assert.equal(anonymous.status, 401);
  });

  await t.test('the database refuses references to the data of someone else', async () => {
    const own = (await luz.api('/accounts', 'POST', { name: 'Propia', type: 'bank', currency: 'EUR', initialBalance: 0 })).data;
    const base = { user_id: luz.userId, amount: 1, transaction_date: today, description: 'Ficticio' };
    const transfer = { ...base, type: 'transfer', account_id: own.id, transfer_account_id: account.id, transfer_amount: 1 };
    assert.equal((await luz.supabase('/transactions', 'POST', transfer)).status, 403);

    const category = (await ana.api('/categories')).data.find((item) => item.type === 'expense').id;
    const rule = { name: 'Gimnasio', amount: 10, currency: 'EUR', accountId: account.id, categoryId: category, startDate: '2030-01-01', frequency: 'monthly', timeZone: 'UTC', isActive: true };
    const recurring = await ana.api('/recurring-expenses', 'POST', rule);
    assert.equal(recurring.status, 201, JSON.stringify(recurring));
    const amount = { user_id: luz.userId, recurring_expense_id: recurring.data.id, amount: 999, effective_from: today };
    assert.equal((await luz.supabase('/recurring_expense_amounts', 'POST', amount)).status, 403);

    // Nor charge it ahead of time, with or without a session.
    const call = { p_user_id: ana.userId, p_execution_time: '2031-01-01T00:00:00Z' };
    const anonymous = await fetch(`${JOURNEY_SUPABASE_URL}/rest/v1/rpc/apply_due_recurring_expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(call),
    });
    assert.equal(anonymous.status, 401);
    const early = await ana.supabase('/rpc/apply_due_recurring_expenses', 'POST', call);
    assert.deepEqual(early, { status: 200, data: [{ created_occurrences: 0, created_transactions: 0 }] });
    assert.equal((await ana.api(`/recurring-expenses/${recurring.data.id}`, 'DELETE')).status, 200);
  });

  await t.test('a profile cannot take the email of someone else', async () => {
    await luz.supabase(`/user_profiles?user_id=eq.${luz.userId}`, 'PATCH', { email: 'eva@example.com' });
    assert.equal(sql(`SELECT email FROM public.user_profiles WHERE user_id = '${luz.userId}'`), 'luz@example.com');
    await signUp('eva@example.com');
  });

  await t.test('one person without an exchange rate does not stop the daily job', async () => {
    const [eur, usd] = await Promise.all(
      ['EUR', 'USD'].map((currency) => luz.api('/accounts', 'POST', { name: currency, type: 'bank', currency, initialBalance: 0 })),
    );
    const change = await luz.api(`/accounts/${eur.data.id}`, 'PATCH', { name: 'EUR', type: 'bank', currency: 'XTS', initialBalance: 0, isActive: true });
    assert.equal(change.error, 'ACCOUNT_CURRENCY_LOCKED');

    const category = (await luz.api('/categories')).data.find((item) => item.type === 'expense').id;
    const rule = { name: 'Nube', amount: 10, currency: 'EUR', categoryId: category, startDate: today, frequency: 'monthly', timeZone: 'UTC', isActive: true };
    for (const account of [eur, usd]) {
      const saved = await luz.api('/recurring-expenses', 'POST', { ...rule, accountId: account.data.id });
      assert.equal(saved.status, 201, JSON.stringify(saved));
    }
    sql(`UPDATE public.accounts SET currency = 'XTS' WHERE id = '${eur.data.id}'`);
    sql(`UPDATE public.recurring_expenses SET timezone = 'UTC' WHERE user_id = '${luz.userId}'`);
    assert.throws(() => sql(`UPDATE public.recurring_expenses SET timezone = 'Nope/Nope' WHERE user_id = '${luz.userId}'`));

    const runJob = async () => {
      const response = await fetch(`${JOURNEY_APP_URL}/api/internal/recurring-expenses/run`, {
        headers: { Authorization: `Bearer ${JOURNEY_CRON_SECRET}` },
      });
      return { status: response.status, ...(await response.json()).data };
    };
    const run = await runJob();
    assert.deepEqual([run.status, run.failed_users, run.failed_rates], [200, 0, 1]);
    const flags = (await luz.api('/recurring-expenses')).data.map((item) => [item.account_id === eur.data.id, item.rate_unavailable]);
    assert.deepEqual(flags.sort(), [[false, false], [true, true]]);

    // Data from before the checks: the person fails and the rest continue.
    sql(`ALTER TABLE public.recurring_expenses DISABLE TRIGGER USER;
         UPDATE public.recurring_expenses SET timezone = 'Nope/Nope' WHERE user_id = '${luz.userId}';
         ALTER TABLE public.recurring_expenses ENABLE TRIGGER USER;`);
    const partial = await runJob();
    assert.deepEqual([partial.status, partial.failed_users], [200, 1]);
    sql(`UPDATE public.recurring_expenses SET timezone = 'UTC' WHERE user_id = '${luz.userId}'`);
  });

  await t.test('nobody uses the app without accepting the current legal texts', async () => {
    const refused = await fetch(`${JOURNEY_APP_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'sin-aceptar@example.com', password: PASSWORD }),
    });
    assert.equal((await refused.json()).error, 'LEGAL_ACCEPTANCE_REQUIRED');
    assert.equal(sql("SELECT count(*) FROM auth.users WHERE email = 'sin-aceptar@example.com'"), '0');

    // Someone from before the texts, or who signed up with Google.
    const sol = await signUp('sol@example.com');
    sql(`DELETE FROM public.user_acceptances WHERE user_id = '${sol.userId}'`);
    assert.equal((await sol.api('/accounts')).error, 'LEGAL_ACCEPTANCE_REQUIRED');
    const page = await fetch(`${JOURNEY_APP_URL}/es/dashboard`, { headers: { cookie: sol.cookie }, redirect: 'manual' });
    assert.match(page.headers.get('location') ?? (await page.text()), /\/es\/legal\/accept/);
    assert.equal((await sol.api('/user/export')).status, 200);
    assert.equal((await sol.api('/user/acceptances', 'POST', { version: 'otra' })).error, 'LEGAL_VERSION_CHANGED');
    assert.equal((await sol.api('/user/acceptances', 'POST', { version: 'journey-1' })).status, 201);
    assert.equal((await sol.api('/accounts')).status, 200);
    assert.deepEqual((await ana.supabase(`/user_acceptances?user_id=eq.${sol.userId}`)).data, []);
  });

  await t.test('no totals leave for the AI before the person accepts the notice', async () => {
    const body = { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1, currency: 'EUR' };
    assert.equal((await ana.api('/insights', 'POST', body)).error, 'AI_NOTICE_REQUIRED');
  });

  await t.test('a person downloads all their data and deletes only their account', async () => {
    const tables = ['accounts', 'transactions', 'recurring_expenses', 'recurring_expense_amounts', 'recurring_expense_occurrences', 'categories', 'budgets', 'user_profiles', 'user_acceptances'];
    const count = (id) => sql(tables.map((name) => `SELECT count(*) FROM public.${name} WHERE user_id = '${id}'`).join(' UNION ALL '));
    const own = (await luz.api('/accounts')).data.filter((item) => item.currency === 'EUR')[0];
    const category = (await luz.api('/categories', 'POST', { name: 'Propia', type: 'expense' })).data;
    assert.equal((await luz.api('/transactions', 'POST', { type: 'expense', amount: 1, accountId: own.id, categoryId: category.id, transactionDate: today, description: 'x' })).status, 201);
    const other = (await luz.api('/accounts', 'POST', { name: 'Otra', type: 'bank', currency: 'EUR', initialBalance: 0 })).data;
    const transfer = { type: 'transfer', amount: 1, transferAmount: 1, accountId: own.id, transferAccountId: other.id, transactionDate: today };
    assert.equal((await luz.api('/transactions', 'POST', transfer)).status, 201);

    const file = await luz.api('/user/export');
    assert.ok(file.data.transactions.length >= 3);
    assert.ok(Object.values(file.data).flat().every((row) => row.user_id === luz.userId));

    const before = count(ana.userId);
    assert.equal((await luz.api('/user/me', 'DELETE', { email: 'ana@example.com' })).error, 'CONFIRMATION_MISMATCH');
    assert.equal((await ana.supabase('/rpc/delete_user_account', 'POST', { p_user_id: luz.userId })).status, 403);
    assert.equal((await luz.api('/user/me', 'DELETE', { email: 'luz@example.com' })).status, 200);
    assert.deepEqual([...new Set(count(luz.userId).split('\n'))], ['0']);
    assert.equal(sql(`SELECT count(*) FROM auth.users WHERE id = '${luz.userId}'`), '0');
    assert.equal(count(ana.userId), before);
  });

  await t.test('only old technical records are deleted', async () => {
    sql(`INSERT INTO public.ai_insight_usage VALUES ('${ana.userId}', now() - INTERVAL '31 days', 1), ('${ana.userId}', now() - INTERVAL '1 day', 1)`);
    assert.equal(sql('SELECT public.purge_technical_records()'), '1');
  });

  await t.test('an account with history is archived instead of deleted', async () => {
    assert.equal((await ana.api(`/accounts/${account.id}`, 'DELETE')).error, 'ACCOUNT_DELETE_BLOCKED');
    const body = { name: account.name, type: account.type, currency: 'EUR', initialBalance: 500 };
    assert.equal((await ana.api(`/accounts/${account.id}`, 'PATCH', { ...body, isActive: false })).data.is_active, false);
    assert.equal((await ana.api('/accounts')).data[0].current_balance, 664.5);
    assert.equal((await ana.api(`/accounts/${account.id}`, 'PATCH', { ...body, isActive: true })).data.is_active, true);
  });

  await t.test('the balance counts every transaction past the limit of 1,000 rows', async () => {
    for (let file = 0; file < 3; file += 1) {
      const rows = Array.from({ length: 400 }, (_, row) => `${today},income,Banco,Salario,1,Fila ${file}-${row},,`);
      const csv = ['date,type,account,category,amount,description,destination_account,destination_amount', ...rows].join('\n');
      const imported = await ana.api('/transactions/import', 'POST', { csv, action: 'commit' });
      assert.equal(imported.data?.imported, 400, JSON.stringify(imported).slice(0, 300));
    }
    assert.equal((await ana.api('/accounts')).data[0].current_balance, 1864.5);
    assert.equal((await ana.api(dashboardPath)).data.totals.total_balance, 1864.5);
  });

  await t.test('the balance is the same before migration 009 is applied', async () => {
    sql('DROP FUNCTION public.finance_monthly_movements()');
    sql("NOTIFY pgrst, 'reload schema'");
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.equal((await ana.supabase('/rpc/finance_monthly_movements', 'POST', {})).data.code, 'PGRST202');
    assert.equal((await ana.api('/accounts')).data[0].current_balance, 1864.5);
  });
});
