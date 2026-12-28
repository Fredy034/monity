import { createClient, type User, type Session, type AuthError } from '@supabase/supabase-js';

function normalizeAbsoluteHttpUrl(value: string, variableName: string) {
  const trimmed = value.trim();

  try {
    const parsed = new URL(trimmed);
    const isHttp = parsed.protocol === 'http:' || parsed.protocol === 'https:';

    // Guard against malformed placeholders like "https://api" that lead to DNS failures.
    const hasLikelyRealHost = parsed.hostname.includes('.') || parsed.hostname === 'localhost';

    if (!isHttp || !hasLikelyRealHost) {
      throw new Error();
    }

    return parsed.origin;
  } catch {
    throw new Error(
      `Invalid ${variableName}: "${value}". Expected an absolute http(s) URL (for example, https://your-project.supabase.co).`,
    );
  }
}

function mapUser(user: User) {
  return {
    id: user.id,
    email: user.email ?? '',
    metadata: user.user_metadata,
    profile: { name: user.user_metadata.name, avatar_url: user.user_metadata.avatar_url },
    emailVerified: Boolean(user.email_confirmed_at),
    createdAt: user.created_at,
  };
}

export type UserSchema = ReturnType<typeof mapUser>;

function authError(error: AuthError | null) {
  return error && { error: error.code, statusCode: error.status, message: error.message };
}

function sessionResult(result: { data: { user: User | null; session: Session | null }; error: AuthError | null }) {
  const { user, session } = result.data;
  return {
    error: authError(result.error),
    data: user && {
      user: mapUser(user),
      accessToken: session?.access_token,
      refreshToken: session?.refresh_token,
      requireEmailVerification: !session,
    },
  };
}

export function createServerInsForgeClient(accessToken?: string | null, admin = false) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = admin ? process.env.SUPABASE_SECRET_KEY : process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Missing Supabase configuration');
  const storage = new Map<string, string>();
  const storageKey = 'monity-auth';
  const database = createClient(url, key, {
    global: { headers: accessToken ? { Authorization: 'Bearer ' + accessToken } : {} },
    auth: {
      storageKey, flowType: 'pkce', autoRefreshToken: false, detectSessionInUrl: false,
      storage: {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => { storage.set(key, value); },
        removeItem: key => { storage.delete(key); },
      },
    },
  });
  const auth = database.auth;
  const verifierKey = storageKey + '-code-verifier';
  return { database, auth: {
    async getCurrentUser() {
      const { data, error } = await auth.getUser(accessToken ?? undefined);
      return { data: { user: data.user && mapUser(data.user) }, error: authError(error) };
    },
    async signInWithPassword(input: { email: string; password: string }) {
      return sessionResult(await auth.signInWithPassword(input));
    },
    async signUp(input: { email: string; password: string; name?: string; redirectTo: string }) {
      return sessionResult(await auth.signUp({ email: input.email, password: input.password,
        options: { data: { name: input.name }, emailRedirectTo: input.redirectTo } }));
    },
    async refreshSession(input: { refreshToken: string }) {
      return sessionResult(await auth.refreshSession({ refresh_token: input.refreshToken }));
    },
    async verifyEmail(input: { email: string; otp: string }) {
      return sessionResult(await auth.verifyOtp({ email: input.email, token: input.otp, type: 'email' }));
    },
    async resendVerificationEmail(input: { email: string; redirectTo: string }) {
      const { data, error } = await auth.resend({ type: 'signup', email: input.email,
        options: { emailRedirectTo: input.redirectTo } });
      return { data: { message: data.messageId }, error: authError(error) };
    },
    async signInWithOAuth(input: { provider: 'google'; redirectTo: string; skipBrowserRedirect: boolean }) {
      const { data, error } = await auth.signInWithOAuth({ provider: input.provider,
        options: { redirectTo: input.redirectTo, skipBrowserRedirect: true } });
      return { data: { url: data.url, codeVerifier: storage.get(verifierKey) }, error: authError(error) };
    },
    async exchangeOAuthCode(code: string, verifier: string) {
      storage.set(verifierKey, verifier);
      return sessionResult(await auth.exchangeCodeForSession(code));
    },
    async signOut() {
      if (accessToken) await auth.admin.signOut(accessToken, 'local');
    },
  }};
}

export function createAdminInsForgeClient() {
  return createServerInsForgeClient(null, true);
}

export function getAppUrl() {
  const rawUrl = process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  return normalizeAbsoluteHttpUrl(rawUrl, 'APP_URL/NEXT_PUBLIC_APP_URL');
}
