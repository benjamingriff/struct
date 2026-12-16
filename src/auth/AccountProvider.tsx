import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { ClerkProvider, useAuth, useClerk, useSSO, useUser } from '@clerk/expo';
import { resourceCache } from '@clerk/expo/resource-cache';
import { tokenCache } from '@clerk/expo/token-cache';
import { Storage } from 'expo-sqlite/kv-store';
import {
  accountToken,
  authConfig,
  connectApple,
  forgetAccount,
  toAccountError,
  type Account,
  type AccountError,
  type AuthConfig,
} from './account.ts';

/** This build's account settings. Expo inlines EXPO_PUBLIC_ variables only when read with dot notation. */
export const buildAuthConfig = authConfig({
  apiUrl: process.env.EXPO_PUBLIC_API_URL,
  publishableKey: process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY,
});

const Context = createContext<Account>({ status: 'unavailable' });
const loading: Account = { status: 'loading' };

/** The current account for settings UI. See `Account` in `./account.ts` for each state. */
export function useAccount() {
  return useContext(Context);
}

/**
 * Provides `useAccount()`. With no config, Clerk is never loaded and every account is unavailable.
 * Signing in only ever starts from `connect()`: nothing here prompts for it.
 */
export function AccountProvider({ config, children }: { config: AuthConfig | null; children: ReactNode }) {
  if (!config) return children;
  return (
    // The update-required view is Clerk's own full-screen UI, so it stays off until a design asks for it.
    <ClerkProvider
      publishableKey={config.publishableKey}
      tokenCache={tokenCache}
      __experimental_resourceCache={resourceCache}
      updateRequiredViewEnabled={false}
    >
      <ClerkAccount apiUrl={config.apiUrl}>{children}</ClerkAccount>
    </ClerkProvider>
  );
}

function ClerkAccount({ apiUrl, children }: { apiUrl: string; children: ReactNode }) {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const { user } = useUser();
  const clerk = useClerk();
  const { startSSOFlow } = useSSO();
  const [pending, setPending] = useState<'connect' | 'signOut' | null>(null);
  const [error, setError] = useState<AccountError | null>(null);
  const busy = useRef(false);
  // One object per account, so PlannerScreen keeps a stable token callback until the account changes.
  const connection = useMemo(
    () => (userId ? { baseUrl: apiUrl, userId, getToken: accountToken(() => clerk.session, userId) } : null),
    [apiUrl, userId, clerk],
  );

  async function run(kind: 'connect' | 'signOut', action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setPending(kind);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(toAccountError(cause));
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  let account: Account = loading;
  if (isLoaded && isSignedIn && connection) {
    const named = user?.id === connection.userId ? user : null;
    account = {
      status: 'signedIn',
      user: {
        id: connection.userId,
        name: named?.fullName ?? null,
        email: named?.primaryEmailAddress?.emailAddress ?? null,
      },
      connection,
      pending,
      error,
      signOut: () =>
        run('signOut', async () => {
          await clerk.signOut();
          await forgetAccount(Storage, apiUrl, connection.userId);
        }),
    };
  } else if (isLoaded) {
    account = { status: 'signedOut', pending, error, connect: () => run('connect', () => connectApple(startSSOFlow)) };
  }
  return <Context.Provider value={account}>{children}</Context.Provider>;
}
