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

export function createServerInsForgeClient(
  accessToken?: string | null,
  admin = false,
  extraHeaders: Record<string, string> = {},
) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = admin ? process.env.SUPABASE_SECRET_KEY : process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Missing Supabase configuration');
  const storage = new Map<string, string>();
  const storageKey = 'monity-auth';
  const database = createClient(url, key, {
    global: { headers: { ...extraHeaders, ...(accessToken ? { Authorization: 'Bearer ' + accessToken } : {}) } },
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

  /** Uses the session just opened by this client, and then closes every other one. */
  async function savePassword(opened: Parameters<typeof sessionResult>[0], password: string) {
    const result = sessionResult(opened);
    if (result.error || !result.data?.accessToken) return result;
    const { error } = await auth.updateUser({ password });
    if (error) {
      await auth.admin.signOut(result.data.accessToken, 'local');
      return { data: null, error: authError(error) };
    }
    const others = await auth.admin.signOut(result.data.accessToken, 'others');
    if (others.error) console.error('Could not close the other sessions:', others.error.code);
    return result;
  }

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
      if (!accessToken) return { error: null };
      const { error } = await auth.admin.signOut(accessToken, 'local');
      return { error: authError(error) };
    },
    async sendPasswordReset(email: string) {
      const { error } = await auth.resetPasswordForEmail(email);
      return { error: authError(error) };
    },
    async resetPassword(input: { email: string; otp: string; password: string }) {
      return savePassword(await auth.verifyOtp({ email: input.email, token: input.otp, type: 'recovery' }), input.password);
    },
    async changePassword(input: { email: string; current: string; password: string }) {
      return savePassword(
        await auth.signInWithPassword({ email: input.email, password: input.current }),
        input.password,
      );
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
