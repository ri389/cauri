import { Poppins_400Regular } from '@expo-google-fonts/poppins/400Regular';
import { Poppins_500Medium } from '@expo-google-fonts/poppins/500Medium';
import { Poppins_600SemiBold } from '@expo-google-fonts/poppins/600SemiBold';
import { Poppins_700Bold } from '@expo-google-fonts/poppins/700Bold';
import { Poppins_800ExtraBold } from '@expo-google-fonts/poppins/800ExtraBold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { OfflineScreen } from '@/components/offline-screen';
import { Toast } from '@/components/toast';
import { SessionProvider, useSession } from '@/lib/session';
import { colors, fonts } from '@/theme';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    Poppins_800ExtraBold,
  });
  // Without the fonts (very unlikely: they ship in the app), the system font is used.
  const ready = fontsLoaded || fontError !== null;

  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="dark" />
        {ready && <Navigation />}
        <Toast />
      </SessionProvider>
    </SafeAreaProvider>
  );
}

function Navigation() {
  const { state } = useSession();
  const loading = state.status === 'loading';

  useEffect(() => {
    if (!loading) void SplashScreen.hideAsync();
  }, [loading]);

  // The splash screen stays up while the stored session is checked.
  if (loading) return null;
  if (state.status === 'offline') return <OfflineScreen />;

  const signedIn = state.status === 'signedIn';
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.canvas },
        headerTintColor: colors.brand,
        headerTitleStyle: { fontFamily: fonts.semibold, color: colors.ink },
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.canvas },
      }}
    >
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(app)" options={{ headerShown: false }} />
      </Stack.Protected>
      {/* An invitation opens signed in or not: it says how to join either way. */}
      <Stack.Screen name="rejoindre/[code]" options={{ title: 'Invitation' }} />
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="connexion" options={{ headerShown: false }} />
        <Stack.Screen name="inscription" options={{ title: 'Créer un compte' }} />
        <Stack.Screen name="mot-de-passe-oublie" options={{ title: 'Mot de passe oublié' }} />
      </Stack.Protected>
    </Stack>
  );
}
