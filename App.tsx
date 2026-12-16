import { useFonts } from 'expo-font';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DMSerifDisplay_400Regular } from '@expo-google-fonts/dm-serif-display/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { plannerConnection, type Connection } from './src/auth/account.ts';
import { AccountProvider, buildAuthConfig, useAccount } from './src/auth/AccountProvider.tsx';
import { PlannerScreen } from './src/ui/PlannerScreen.tsx';

/** A host that injects `connection` owns the session, so the build's own Clerk sign-in stays off. */
export default function App({ connection }: { connection?: Connection }) {
  return (
    <AccountProvider config={connection ? null : buildAuthConfig}>
      <Planner injected={connection} />
    </AccountProvider>
  );
}

function Planner({ injected }: { injected?: Connection }) {
  const connection = plannerConnection(useAccount(), injected);
  // Keys become the fontFamily names used in src/ui/theme.ts.
  const [loaded, error] = useFonts({ DMSerifDisplay_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  // Render with system fonts rather than a blank screen if loading fails.
  if (!loaded && !error) return null;
  return (
    <SafeAreaProvider>
      {/* A new account remounts the planner, dropping the previous account's adapter and displayed state. */}
      <PlannerScreen key={JSON.stringify([connection?.baseUrl, connection?.userId])} connection={connection} />
    </SafeAreaProvider>
  );
}
