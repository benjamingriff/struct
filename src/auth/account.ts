import type { Session } from '../data/planner.ts';

/** A signed-in account's planner connection, as App passes it to `mobilePlanner`. */
export type Connection = Session & { baseUrl: string };

export type AccountUser = { id: string; name: string | null; email: string | null };

/** Why the last connect or sign out failed. A closed browser is not a failure. */
export type AccountError = { code: 'missing_requirements'; fields: string[] } | { code: 'failed'; cause: unknown };

type Progress = { pending: 'connect' | 'signOut' | null; error: AccountError | null };

/**
 * The account state for settings UI, read with `useAccount()` from `src/auth/AccountProvider.tsx`.
 *
 * - `unavailable`: this build has no API URL or Clerk key, or the host injected its own connection.
 * - `loading`: Clerk is starting. The app shows no planner meanwhile.
 * - `signedOut`: `connect()` starts Apple sign-in in the browser. Nothing local is uploaded.
 * - `signedIn`: `connection` drives the planner. `signOut()` also forgets this account's cached days.
 */
export type Account =
  | { status: 'unavailable' }
  | { status: 'loading' }
  | ({ status: 'signedOut'; connect: () => Promise<void> } & Progress)
  | ({ status: 'signedIn'; user: AccountUser; connection: Connection; signOut: () => Promise<void> } & Progress);

export type AuthConfig = { apiUrl: string; publishableKey: string };

/**
 * Reads the compiled-in `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`. Null unless
 * both are valid, which keeps the default build local-only with no Clerk at all.
 */
export function authConfig(env: { apiUrl?: string; publishableKey?: string }): AuthConfig | null {
  const apiUrl = env.apiUrl?.trim().replace(/\/+$/, '') ?? '';
  const publishableKey = env.publishableKey?.trim() ?? '';
  if (!/^pk_(test|live)_\S+$/.test(publishableKey)) return null;
  try {
    const url = new URL(apiUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
  } catch {
    return null;
  }
  return { apiUrl, publishableKey };
}

/** The planner's connection: an injected one always wins, then a signed-in account, else local mode. */
export function plannerConnection(account: Account, injected?: Connection): Connection | undefined {
  return injected ?? (account.status === 'signedIn' ? account.connection : undefined);
}

type LiveSession = { user?: { id: string } | null; getToken: () => Promise<string | null> } | null | undefined;

/**
 * A token callback bound to one account. It reads the live session on every call, so tokens stay
 * fresh, and returns null once that account is no longer the signed-in one. A planner left over
 * from a previous account can then never send the next account's token.
 */
export function accountToken(current: () => LiveSession, userId: string) {
  return async () => {
    const session = current();
    if (session?.user?.id !== userId) return null;
    const token = await session.getToken();
    return current()?.user?.id === userId ? token : null;
  };
}

type StartSSO = (params: { strategy: 'oauth_apple' }) => Promise<{
  createdSessionId: string | null;
  authSessionResult: { type: string } | null;
  setActive?: (params: { session: string }) => Promise<void>;
  signUp?: { status: string | null; missingFields: string[] } | null;
}>;

/** Runs Clerk's browser Apple flow and activates the new session. Resolves quietly when the browser is closed. */
export async function connectApple(startSSOFlow: StartSSO) {
  const { createdSessionId, authSessionResult, setActive, signUp } = await startSSOFlow({ strategy: 'oauth_apple' });
  if (createdSessionId && setActive) return setActive({ session: createdSessionId });
  // A closed browser can still return an earlier unfinished sign-up, so only a completed browser step counts.
  if (authSessionResult?.type === 'success' && signUp?.status === 'missing_requirements')
    throw new MissingRequirements(signUp.missingFields);
}

class MissingRequirements extends Error {
  readonly fields: string[];
  constructor(fields: string[]) {
    super('missing_requirements');
    this.fields = fields;
  }
}

export function toAccountError(cause: unknown): AccountError {
  return cause instanceof MissingRequirements ? { code: 'missing_requirements', fields: cause.fields } : { code: 'failed', cause };
}

type KeyStore = { getAllKeys: () => Promise<string[]>; multiRemove: (keys: string[]) => Promise<void> };

/** Removes the days `mobilePlanner` cached for one account on one server, leaving the personal planner, old demo keys and other accounts alone. */
export async function forgetAccount(storage: KeyStore, baseUrl: string, userId: string) {
  const keys = (await storage.getAllKeys()).filter((key) => {
    try {
      const [kind, server, account] = JSON.parse(key) as unknown[];
      return kind === 'planner' && server === baseUrl && account === userId;
    } catch {
      return false;
    }
  });
  if (keys.length) await storage.multiRemove(keys);
}
