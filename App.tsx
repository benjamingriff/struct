import { useFonts } from 'expo-font';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DMSerifDisplay_400Regular } from '@expo-google-fonts/dm-serif-display/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { PlannerScreen, type Connection } from './src/ui/PlannerScreen.tsx';

export default function App({ connection }: { connection?: Connection }) {
  // Keys become the fontFamily names used in src/ui/theme.ts.
  const [loaded, error] = useFonts({ DMSerifDisplay_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  // Render with system fonts rather than a blank screen if loading fails.
  if (!loaded && !error) return null;
  return (
    <SafeAreaProvider>
      <PlannerScreen key={JSON.stringify([connection?.baseUrl, connection?.userId])} connection={connection} />
    </SafeAreaProvider>
  );
}
