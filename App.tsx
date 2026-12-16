import { useMemo, useState } from 'react';
import { useFonts } from 'expo-font';
import { Storage } from 'expo-sqlite/kv-store';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DMSerifDisplay_400Regular } from '@expo-google-fonts/dm-serif-display/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { plannerConnection, type Account, type Connection } from './src/auth/account.ts';
import { AccountProvider, buildAuthConfig, useAccount } from './src/auth/AccountProvider.tsx';
import { personalPlanner } from './src/data/days.ts';
import { mobilePlanner } from './src/data/planner.ts';
import { PlannerScreen } from './src/ui/PlannerScreen.tsx';
import { Settings, SettingsPanel, type SettingsScreen } from './src/ui/Settings.tsx';

/** A host that injects `connection` owns the session, so the build's own Clerk sign-in stays off. */
export default function App({ connection }: { connection?: Connection }) {
  return (
    <AccountProvider config={connection ? null : buildAuthConfig}>
      <AccountPlanner injected={connection} />
    </AccountProvider>
  );
}

function AccountPlanner({ injected }: { injected?: Connection }) {
  return <Planner account={useAccount()} injected={injected} />;
}

/**
 * The app for one account state: the injected connection, else the signed-in account, else this device's
 * personal planner. While Clerk is starting nothing is shown, so a signed-in person never sees or edits
 * local plans by mistake. Exported so a host or test can supply the account state.
 */
export function Planner({ account, injected }: { account: Account; injected?: Connection }) {
  const connection = plannerConnection(account, injected);
  const [personal] = useState(() => personalPlanner(Storage));
  // One adapter per server and user, even if a host passes a new connection object on each render.
  const remote = useMemo(
    () => connection && mobilePlanner(connection.baseUrl, connection),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [connection?.baseUrl, connection?.userId],
  );
  const starting = !injected && account.status === 'loading';
  const planner = starting ? null : (remote ?? personal);
  const [screen, setScreen] = useState<SettingsScreen | null>(null);
  const [version, setVersion] = useState(0);
  // Signing out returns settings to the top, as the design does. Signing in stays on the account screen.
  const userId = account.status === 'signedIn' ? account.user.id : null;
  const [lastUser, setLastUser] = useState(userId);
  if (userId !== lastUser) {
    setLastUser(userId);
    if (!userId && screen) setScreen('root');
  }
  // Keys become the fontFamily names used in src/ui/theme.ts.
  const [loaded, error] = useFonts({ DMSerifDisplay_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  // Render with system fonts rather than a blank screen if loading fails.
  if (!loaded && !error) return null;
  // A new account remounts the planner and settings, dropping the previous account's adapter and displayed state.
  const key = JSON.stringify(starting ? ['starting'] : [connection?.baseUrl, connection?.userId]);
  return (
    <SafeAreaProvider>
      <PlannerScreen key={key} planner={planner} version={version} openSettings={planner ? () => setScreen('root') : undefined} />
      {screen && planner ? (
        <SettingsPanel close={() => setScreen(null)}>
          <Settings
            key={key}
            screen={screen}
            go={setScreen}
            account={account}
            injected={!!injected}
            planner={planner}
            personal={personal}
            remote={(account.status === 'signedIn' && !injected && remote) || null}
            changed={() => setVersion((v) => v + 1)}
          />
        </SettingsPanel>
      ) : null}
    </SafeAreaProvider>
  );
}
