import { Stack } from 'expo-router';
import { colors, fonts } from '@/theme';

/** Signed-in screens: the tabs, and the tontine screens stacked above them. */
export default function SignedInLayout() {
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
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="tontines/nouvelle" options={{ title: 'Créer une tontine' }} />
      <Stack.Screen name="tontines/[id]/index" options={{ title: '' }} />
      <Stack.Screen name="tontines/[id]/journal" options={{ title: 'Journal' }} />
      <Stack.Screen name="tontines/[id]/tirage" options={{ title: 'Tirage au sort' }} />
      <Stack.Screen name="tontines/[id]/valider" options={{ title: 'Paiements à valider' }} />
      <Stack.Screen name="tontines/[id]/tours/[roundId]/index" options={{ title: '' }} />
      <Stack.Screen
        name="tontines/[id]/tours/[roundId]/payer"
        options={{ title: 'Déclarer mon paiement', presentation: 'modal' }}
      />
    </Stack>
  );
}
