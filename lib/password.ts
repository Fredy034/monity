export const MIN_PASSWORD_LENGTH = 8;

/** Supabase stores a bcrypt hash, which ignores everything after 72 bytes. */
export function isPasswordLengthValid(password: string) {
  return password.length >= MIN_PASSWORD_LENGTH && new TextEncoder().encode(password).length <= 72;
}
