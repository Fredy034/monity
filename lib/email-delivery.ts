import { jsonError } from '@/lib/insforge/api';

/**
 * Sign-up and recovery by email need messages with a code, and Supabase only sends them to everyone
 * with an SMTP provider. Without it, new accounts use Google and existing passwords keep working.
 */
export function isEmailDeliveryEnabled() {
  return process.env.EMAIL_DELIVERY === 'true';
}

/** The answer of the routes that depend on a message, or null when they can continue. */
export function refuseWithoutEmailDelivery() {
  return isEmailDeliveryEnabled()
    ? null
    : jsonError(403, 'EMAIL_DELIVERY_DISABLED', 'Monity does not send emails yet. Continue with Google.');
}
