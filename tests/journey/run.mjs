// Runs the journey against a disposable copy of the services. It never reads the project's own Supabase.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const name = `monity-journey-${process.pid}`;
const containers = ['db', 'auth', 'rest'].map((service) => `${name}-${service}`);
const [db, authService, rest] = containers;
const [appPort, gatewayPort, authPort, restPort, ratesPort] = [3310, 3311, 3312, 3313, 3314];
const cronSecret = randomBytes(16).toString('hex');
const jwtSecret = randomBytes(32).toString('hex');
let app;
let gateway;
let rates;

const docker = (args, input) =>
  execFileSync('docker', args, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] });
const sql = (text) =>
  docker(['exec', '-i', db, 'psql', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], text);

function signToken(claims) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ exp: Math.floor(Date.now() / 1000) + 3600, ...claims })}`;
  return `${body}.${createHmac('sha256', jwtSecret).update(body).digest('base64url')}`;
}

async function waitFor(label, check) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (await check().catch(() => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${label} did not start.`);
}
const answers = (url) => () => fetch(url).then((response) => response.status < 500);

/** Joins both services under one address, as Supabase does. */
function startGateway() {
  gateway = http.createServer((request, response) => {
    const isAuth = request.url.startsWith('/auth/v1');
    const headers = { ...request.headers };
    // A publishable key is not a token: without this, the request would be refused instead of anonymous.
    if (!headers.authorization?.includes('.')) delete headers.authorization;
    const target = http.request(
      {
        host: '127.0.0.1',
        port: isAuth ? authPort : restPort,
        path: request.url.replace(/^\/(auth|rest)\/v1/, '') || '/',
        method: request.method,
        headers,
      },
      (result) => {
        response.writeHead(result.statusCode, result.headers);
        result.pipe(response);
      },
    );
    target.on('error', () => response.writeHead(502).end());
    request.pipe(target);
  });
  return new Promise((resolve) => gateway.listen(gatewayPort, '127.0.0.1', resolve));
}

/** Exchange rates like Frankfurter v2, where only EUR and USD have one. */
function startRates() {
  rates = http.createServer((request, response) => {
    const query = new URL(request.url, 'http://localhost').searchParams;
    const [base, quote] = [query.get('base'), query.get('quotes')];
    const known = [base, quote].every((currency) => ['EUR', 'USD'].includes(currency));
    response.writeHead(known ? 200 : 422, { 'Content-Type': 'application/json' });
    const date = new Date().toISOString().slice(0, 10);
    response.end(JSON.stringify(known ? [{ date, base, quote, rate: 2 }] : { message: 'invalid currency' }));
  });
  return new Promise((resolve) => rates.listen(ratesPort, '127.0.0.1', resolve));
}

function cleanUp() {
  app?.kill();
  rates?.close();
  gateway?.close();
  gateway?.closeAllConnections();
  spawnSync('docker', ['rm', '-f', ...containers], { stdio: 'ignore' });
  spawnSync('docker', ['network', 'rm', name], { stdio: 'ignore' });
}

async function main() {
  docker(['network', 'create', name]);
  docker(['run', '-d', '--name', db, '--network', name, '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgres:16-alpine']);
  // The first start of this image restarts the server, so it checks over the network, which opens last.
  await waitFor('PostgreSQL', async () => {
    docker(['exec', db, 'pg_isready', '-q', '-h', '127.0.0.1', '-U', 'postgres']);
    return true;
  });
  sql(readFileSync(new URL('bootstrap.sql', import.meta.url), 'utf8'));

  const authEnvironment = {
    GOTRUE_API_HOST: '0.0.0.0',
    GOTRUE_API_PORT: '9999',
    API_EXTERNAL_URL: `http://localhost:${gatewayPort}`,
    GOTRUE_SITE_URL: `http://localhost:${appPort}`,
    GOTRUE_DB_DRIVER: 'postgres',
    GOTRUE_DB_DATABASE_URL: `postgres://supabase_auth_admin@${db}:5432/postgres?sslmode=disable`,
    GOTRUE_JWT_SECRET: jwtSecret,
    GOTRUE_JWT_AUD: 'authenticated',
    GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated',
    GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true',
    GOTRUE_MAILER_AUTOCONFIRM: 'true',
  };
  docker([
    'run', '-d', '--name', authService, '--network', name, '-p', `127.0.0.1:${authPort}:9999`,
    ...Object.entries(authEnvironment).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
    'supabase/gotrue:v2.177.0',
  ]);
  // Auth creates auth.users and auth.uid(), which the migrations use.
  await waitFor('Supabase Auth', answers(`http://127.0.0.1:${authPort}/health`));

  const migrations = new URL('../../insforge/migrations/', import.meta.url);
  for (const file of readdirSync(migrations).filter((item) => item.endsWith('.sql')).sort()) {
    sql(readFileSync(new URL(file, migrations), 'utf8'));
  }

  docker([
    'run', '-d', '--name', rest, '--network', name, '-p', `127.0.0.1:${restPort}:3000`,
    '-e', `PGRST_DB_URI=postgres://authenticator@${db}:5432/postgres`,
    '-e', 'PGRST_DB_SCHEMAS=public',
    '-e', 'PGRST_DB_ANON_ROLE=anon',
    '-e', `PGRST_JWT_SECRET=${jwtSecret}`,
    'postgrest/postgrest:v12.2.12',
  ]);
  await waitFor('PostgREST', answers(`http://127.0.0.1:${restPort}/`));
  await startGateway();
  await startRates();

  // These values win over .env.local, so the build cannot reach the real project.
  const environment = {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: `http://localhost:${gatewayPort}`,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'journey-publishable-key',
    SUPABASE_SECRET_KEY: signToken({ role: 'service_role' }),
    NEXT_PUBLIC_APP_URL: `http://localhost:${appPort}`,
    APP_URL: `http://localhost:${appPort}`,
    // Never used: the test stops before the request leaves.
    OPENROUTER_API_KEY: 'journey-key',
    LEGAL_VERSION: 'journey-1',
    LEGAL_EFFECTIVE_DATE: '2027-01-15',
    LEGAL_LOCATION: 'Ciudad Ficticia',
    LEGAL_PHONE: '+57 300 000 0000',
    LEGAL_CONTROLLER: 'Persona Ficticia',
    LEGAL_CONTACT_EMAIL: 'contacto@example.com',
    LEGAL_DATA_REGIONS: 'Estados Unidos',
    FX_RATE_API_URL: `http://127.0.0.1:${ratesPort}`,
    CRON_SECRET: cronSecret,
    EMAIL_DELIVERY: 'true',
  };
  const next = fileURLToPath(new URL('../../node_modules/next/dist/bin/next', import.meta.url));
  execFileSync(process.execPath, [next, 'build'], { cwd: root, env: environment, stdio: 'inherit' });
  app = spawn(process.execPath, [next, 'start', '-p', String(appPort)], { cwd: root, env: environment, stdio: 'inherit' });
  await waitFor('Monity', answers(`http://localhost:${appPort}/es`));

  const test = spawn(process.execPath, ['--test', fileURLToPath(new URL('journey.test.mjs', import.meta.url))], {
    cwd: root,
    env: {
      ...process.env,
      JOURNEY_APP_URL: `http://localhost:${appPort}`,
      JOURNEY_SUPABASE_URL: `http://localhost:${gatewayPort}`,
      JOURNEY_DB_CONTAINER: db,
      JOURNEY_CRON_SECRET: cronSecret,
    },
    stdio: 'inherit',
  });
  return new Promise((resolve) => test.on('exit', (code) => resolve(code ?? 1)));
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    cleanUp();
    process.exit(1);
  });
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  cleanUp();
}
