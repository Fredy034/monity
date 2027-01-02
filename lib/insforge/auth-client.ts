import { headers } from 'next/headers';

import { createServerInsForgeClient } from './client';

/**
 * Client for sign-in, sign-up and recovery. Supabase limits attempts by address, and without this
 * every person shares the address of the server. Supabase only accepts the header with a secret key,
 * and only Vercel guarantees that x-real-ip is real, so it must be turned on explicitly.
 */
export async function createAuthInsForgeClient() {
  const ip = (await headers()).get('x-real-ip');
  const canForward = process.env.FORWARD_CLIENT_IP === 'true' && process.env.SUPABASE_SECRET_KEY?.startsWith('sb_secret_');
  return canForward && ip
    ? createServerInsForgeClient(null, true, { 'Sb-Forwarded-For': ip })
    : createServerInsForgeClient();
}
