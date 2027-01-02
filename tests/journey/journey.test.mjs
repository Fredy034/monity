import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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

  await t.test('a CDT takes money out of an account and only its gain is income', async () => {
    const eva = await signUp('inversora@example.com');
    const bank = (await eva.api('/accounts', 'POST', { name: 'Banco', type: 'bank', currency: 'COP', initialBalance: 1500000 })).data;
    const wallet = (await eva.api('/accounts', 'POST', { name: 'Bolsillo', type: 'cash', currency: 'COP', initialBalance: 0 })).data;
    const dollars = (await eva.api('/accounts', 'POST', { name: 'Ahorro', type: 'bank', currency: 'USD', initialBalance: 0 })).data;
    const balances = async () => {
      const rows = (await eva.api('/accounts')).data;
      return [bank, wallet].map((item) => rows.find((row) => row.id === item.id).current_balance);
    };
    const totals = async () => {
      const { currency_summaries: all } = (await eva.api(`${dashboardPath}&currency=COP`)).data;
      const { total_balance, invested_amount, month_income, month_expense } = all.find((item) => item.currency === 'COP');
      return [total_balance, invested_amount, month_income, month_expense];
    };
    const list = async () => (await eva.api('/investments')).data;
    const cdt = { accountId: bank.id, principal: 200000, annualRate: 10, startDate: today, termMonths: 12, isDeducted: true };

    const created = await eva.api('/investments', 'POST', cdt);
    assert.equal(created.status, 201, JSON.stringify(created));
    const path = `/investments/${created.data.id}`;
    assert.deepEqual(await totals(), [1300000, 200000, 0, 0]);

    // Corrections replace the opening movement.
    assert.equal((await eva.api(path, 'PATCH', { ...cdt, principal: 300000, isDeducted: false })).status, 200);
    assert.deepEqual(await totals(), [1500000, 300000, 0, 0]);
    assert.equal((await eva.api(`/accounts/${bank.id}`, 'DELETE')).error, 'ACCOUNT_DELETE_BLOCKED');
    assert.equal((await eva.api(path, 'PATCH', cdt)).status, 200);
    assert.deepEqual(await totals(), [1300000, 200000, 0, 0]);

    // Its movements change only with it.
    const [movement] = (await eva.api('/transactions')).data;
    assert.equal(movement.investment_id, created.data.id);
    assert.equal((await eva.api(`/transactions/${movement.id}`, 'DELETE')).error, 'TRANSACTION_FROM_INVESTMENT');
    const edit = { type: 'adjustment', amount: -1, accountId: bank.id, transactionDate: today, description: 'x' };
    assert.equal((await eva.api(`/transactions/${movement.id}`, 'PATCH', edit)).error, 'TRANSACTION_FROM_INVESTMENT');

    // Nobody else can see it, end it or attach movements to it.
    assert.deepEqual((await ana.api('/investments')).data, []);
    assert.deepEqual((await ana.supabase('/investments')).data, []);
    assert.equal((await ana.api(path, 'DELETE')).error, 'INVESTMENT_NOT_FOUND');
    assert.equal((await ana.api('/investments', 'POST', cdt)).error, 'INVALID_ACCOUNT');
    const forged = { user_id: ana.userId, account_id: account.id, type: 'adjustment', amount: 1, transaction_date: today, description: 'x', investment_id: created.data.id };
    assert.equal((await ana.supabase('/transactions', 'POST', forged)).status, 403);
    const anonymous = await fetch(`${JOURNEY_SUPABASE_URL}/rest/v1/investments`);
    assert.equal(anonymous.status, 401);

    const collect = { outcome: 'collected', finalAmount: 219200, closedOn: today, accountId: wallet.id };
    assert.equal((await eva.api(`${path}/close`, 'POST', { ...collect, closedOn: '2020-01-01' })).error, 'INVALID_CLOSING_DATE');
    assert.equal((await eva.api(`${path}/close`, 'POST', { ...collect, accountId: dollars.id })).error, 'INVALID_ACCOUNT');
    assert.equal((await eva.api(`${path}/close`, 'POST', collect)).status, 200);
    assert.deepEqual(await balances(), [1300000, 219200]);
    assert.deepEqual(await totals(), [1519200, 0, 19200, 0]);
    assert.equal((await eva.api(`${path}/close`, 'POST', collect)).error, 'INVESTMENT_STATUS_CHANGED');
    assert.equal((await eva.api(`${path}/close`, 'DELETE')).status, 200);
    assert.deepEqual(await totals(), [1300000, 200000, 0, 0]);

    // A renewal moves no money. The whole gain is income when the last CDT is collected.
    const renew = { outcome: 'renewed', finalAmount: 220000, closedOn: today, annualRate: 9, termMonths: 6 };
    assert.equal((await eva.api(`${path}/close`, 'POST', renew)).status, 200);
    assert.deepEqual(await totals(), [1300000, 220000, 0, 0]);
    assert.equal((await eva.api(path, 'DELETE')).error, 'INVESTMENT_RENEWED');
    const second = (await list()).find((item) => item.status === 'active');
    assert.equal((await eva.api(`/investments/${second.id}`, 'PATCH', { ...cdt, principal: 1, annualRate: 8 })).status, 200);
    const edited = (await list()).find((item) => item.id === second.id);
    assert.deepEqual([edited.principal, edited.contributed, edited.annual_rate], [220000, 200000, 8]);
    assert.equal((await eva.api(`/investments/${second.id}/close`, 'POST', { ...collect, finalAmount: 230000 })).status, 200);
    assert.deepEqual(await totals(), [1530000, 0, 30000, 0]);

    // Deleting the renewal brings the first one back, and deleting that one leaves no trace.
    assert.equal((await eva.api(`/investments/${second.id}`, 'DELETE')).status, 200);
    assert.deepEqual(await totals(), [1300000, 200000, 0, 0]);
    // A loss returns less money and is not income.
    assert.equal((await eva.api(`${path}/close`, 'POST', { ...collect, finalAmount: 190000 })).status, 200);
    assert.deepEqual(await totals(), [1490000, 0, 0, 0]);
    assert.equal((await eva.api(path, 'DELETE')).status, 200);
    assert.deepEqual(await totals(), [1500000, 0, 0, 0]);

    // Monthly interest is income while the principal stays invested.
    const monthly = { ...cdt, payout: 'monthly', nominalRate: 9.5, termMonths: 2 };
    const paying = `/investments/${(await eva.api('/investments', 'POST', monthly)).data.id}`;
    const interest = { accountId: wallet.id, amount: 1500, paidOn: today };
    assert.equal((await eva.api(`${paying}/payouts`, 'POST', { ...interest, accountId: dollars.id })).error, 'INVALID_ACCOUNT');
    assert.equal((await ana.api(`${paying}/payouts`, 'POST', interest)).error, 'INVESTMENT_NOT_FOUND');
    assert.equal((await eva.api(`${paying}/payouts`, 'POST', interest)).status, 200);
    assert.deepEqual(await totals(), [1301500, 200000, 1500, 0]);
    // A correction keeps what was paid, and cannot contradict it.
    assert.equal((await eva.api(paying, 'PATCH', { ...monthly, principal: 250000 })).status, 200);
    assert.deepEqual(await totals(), [1251500, 250000, 1500, 0]);
    assert.equal((await eva.api(paying, 'PATCH', cdt)).error, 'INVESTMENT_HAS_PAYOUTS');
    assert.equal((await eva.api(paying, 'PATCH', monthly)).status, 200);
    assert.equal((await eva.api(`${paying}/payouts`, 'POST', interest)).status, 200);
    assert.equal((await eva.api(`${paying}/payouts`, 'POST', interest)).error, 'INVESTMENT_NO_PAYOUT_DUE');
    assert.equal((await eva.api(paying, 'PATCH', { ...monthly, termMonths: 1 })).error, 'INVESTMENT_HAS_PAYOUTS');
    assert.equal((await eva.api(`${paying}/payouts`, 'DELETE')).status, 200);
    const paid = (await list()).find((item) => item.status === 'active');
    assert.deepEqual([paid.payout, paid.nominal_rate, paid.payouts_count, paid.payouts_total], ['monthly', 9.5, 1, 1500]);
    // The principal returns with the last interest, and undoing that keeps the first payment.
    assert.equal((await eva.api(`${paying}/close`, 'POST', { ...collect, finalAmount: 201500 })).status, 200);
    assert.deepEqual(await totals(), [1503000, 0, 3000, 0]);
    assert.equal((await eva.api(`${paying}/close`, 'DELETE')).status, 200);
    assert.deepEqual(await totals(), [1301500, 200000, 1500, 0]);
    assert.equal((await eva.api(paying, 'DELETE')).status, 200);
    assert.deepEqual(await totals(), [1500000, 0, 0, 0]);

    // The account of the person can still be deleted, with a renewed CDT in it.
    const last = await eva.api('/investments', 'POST', cdt);
    assert.equal((await eva.api(`/investments/${last.data.id}/close`, 'POST', renew)).status, 200);
    assert.equal((await eva.api('/user/export')).data.investments.length, 2);
    assert.equal((await eva.api('/user/me', 'DELETE', { email: 'inversora@example.com' })).status, 200);
    assert.equal(sql(`SELECT count(*) FROM public.investments WHERE user_id = '${eva.userId}'`), '0');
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

  await t.test('signing out ends the session even when the access token is no longer valid', async () => {
    const { cookie } = await signUp('rio@example.com');
    const refresh = cookie.match(/monity_refresh_token=[^;]+/)[0];
    const post = (path, headers, body) => fetch(`${JOURNEY_APP_URL}/api/auth/${path}`, { method: 'POST', headers, body });
    assert.equal((await post('logout', { cookie: `monity_access_token=expired; ${refresh}` })).status, 200);
    assert.notEqual((await post('refresh', { cookie: refresh })).status, 200);

    // Nor does a token sent in the body open a session.
    const other = (await signUp('mar@example.com')).cookie.match(/monity_refresh_token=([^;]+)/)[1];
    const body = JSON.stringify({ refreshToken: other });
    assert.equal((await post('refresh', { 'Content-Type': 'application/json' }, body)).status, 401);
  });

  await t.test('another site cannot sign a person in to its own account', async () => {
    const attempt = (headers) => fetch(`${JOURNEY_APP_URL}/api/auth/login`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email: 'ana@example.com', password: PASSWORD }),
    });
    assert.equal((await attempt({ 'Content-Type': 'text/plain', Origin: 'https://other.example' })).status, 403);
    assert.equal((await attempt({ 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await attempt({ 'Content-Type': 'application/json', Origin: JOURNEY_APP_URL })).status, 200);
  });

  await t.test('a password needs 8 characters and can be changed and recovered', async () => {
    const email = 'paz@example.com';
    const call = (path, body, cookie = '') => fetch(`${JOURNEY_APP_URL}/api${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify(body),
    });
    const weak = await call('/auth/register', { email, password: 'aaaaaa', legalVersion: 'journey-1' });
    assert.equal((await weak.json()).error, 'PASSWORD_LENGTH');

    const paz = await signUp(email);
    const wrong = await call('/user/password', { currentPassword: 'Otra-1234567', newPassword: 'Nueva-1234567' }, paz.cookie);
    assert.equal((await wrong.json()).error, 'WRONG_CURRENT_PASSWORD');
    assert.equal((await call('/user/password', { currentPassword: PASSWORD, newPassword: 'Nueva-1234567' }, paz.cookie)).status, 200);
    // The session of the other device is closed.
    assert.notEqual((await call('/auth/refresh', {}, paz.cookie.match(/monity_refresh_token=[^;]+/)[0])).status, 200);
    assert.equal((await call('/auth/login', { email, password: PASSWORD })).ok, false);

    const unknown = await call('/auth/password/forgot', { email: 'nadie@example.com' });
    const known = await call('/auth/password/forgot', { email });
    assert.deepEqual([known.status, await known.text()], [unknown.status, await unknown.text()]);

    // There is no mailbox here, so the code is found from the hash that Supabase Auth keeps.
    const hash = sql(`SELECT recovery_token FROM auth.users WHERE id = '${paz.userId}'`).replace('pkce_', '');
    let otp;
    for (let code = 0; code < 1e6 && !otp; code += 1) {
      const text = String(code).padStart(6, '0');
      if (createHash('sha224').update(email + text).digest('hex') === hash) otp = text;
    }
    assert.ok(otp);
    const wrongCode = otp === '000000' ? '000001' : '000000';
    assert.equal((await call('/auth/password/reset', { email, otp: wrongCode, password: 'Final-1234567' })).ok, false);
    assert.equal((await call('/auth/password/reset', { email, otp, password: 'Final-1234567' })).status, 200);
    assert.equal((await call('/auth/login', { email, password: 'Final-1234567' })).status, 200);
  });

  await t.test('pages protect themselves and do not store the language without a choice', async () => {
    const page = await fetch(`${JOURNEY_APP_URL}/es/sign-in`);
    assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(page.headers.get('x-powered-by'), null);
    assert.deepEqual(page.headers.getSetCookie(), []);
  });

  await t.test('a request that is not valid gets a clear answer without details of the database', async () => {
    const cursor = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const injected = cursor({ transactionDate: '2027-01-01,amount.gt.0', id: account.id });
    for (const path of [`/transactions?cursor=${injected}`, '/transactions?accountId=x', '/transactions?fromDate=ayer', '/transactions/export?toDate=2027-02-30', '/budgets?periodMonth=x', '/dashboard?accountId=x']) {
      const answer = await ana.api(path).catch(() => ({ status: 200 }));
      assert.ok(answer.status < 500, `${path} ${answer.status}`);
      assert.doesNotMatch(JSON.stringify(answer), /syntax|relation|constraint|column/i, path);
    }
    assert.equal((await ana.api(`/transactions?cursor=${injected}`)).error, 'INVALID_CURSOR');
    assert.equal((await ana.api('/accounts/x', 'DELETE')).error, 'INVALID_ID');
    const first = await ana.api('/transactions?pageSize=1');
    const second = await ana.api(`/transactions?pageSize=1&cursor=${first.page.nextCursor}`);
    assert.equal(second.status, 200);
    assert.notEqual(second.data[0].id, first.data[0].id);

    const long = { name: 'a'.repeat(121), type: 'bank', currency: 'EUR', initialBalance: 0 };
    assert.equal((await ana.api('/accounts', 'POST', long)).status, 400);
    const direct = { user_id: ana.userId, name: 'a'.repeat(201), type: 'bank', currency: 'EUR' };
    assert.equal((await ana.supabase('/accounts', 'POST', direct)).status, 400);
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
