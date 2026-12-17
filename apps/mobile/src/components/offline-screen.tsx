import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession } from '@/lib/session';
import { colors } from '@/theme';
import { OfflineIcon } from './icons';
import { Button, Screen, Text, Title } from './ui';

/** At launch, a session is stored but the API cannot be reached. */
export function OfflineScreen() {
  const { reload, signOut } = useSession();
  const [busy, setBusy] = useState(false);
  return (
    <Screen centered edges={['top', 'bottom']}>
      <View style={styles.box}>
        <View style={styles.icon}>
          <OfflineIcon size={32} color={colors.brand} />
        </View>
        <Title>Pas de connexion</Title>
        <Text color={colors.muted} style={styles.text}>
          Cauri n’arrive pas à joindre le serveur. Vérifiez votre réseau, puis réessayez.
        </Text>
      </View>
      <Button
        busy={busy}
        onPress={async () => {
          setBusy(true);
          await reload();
          setBusy(false);
        }}
      >
        Réessayer
      </Button>
      <Button variant="link" onPress={signOut}>
        Se déconnecter
      </Button>
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: 10 },
  icon: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 32,
    backgroundColor: colors.brandSoft,
  },
  text: { textAlign: 'center' },
});
