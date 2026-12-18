import {
  formatDateFr,
  formatFcfa,
  frequencyLabelFr,
  invitationPreviewSchema,
  tontineSchema,
} from '@cauri/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { CauriMark } from '@/components/icons';
import { flash } from '@/components/toast';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Label,
  Loading,
  Screen,
  Text,
  Title,
} from '@/components/ui';
import { api, ApiProblem } from '@/lib/api';
import { rememberInvitation } from '@/lib/invitations';
import { useSession } from '@/lib/session';
import { useLoader } from '@/lib/use-api';
import { useSubmit } from '@/lib/use-submit';
import { colors, radius } from '@/theme';

/**
 * The invitation shared on WhatsApp (cauri://rejoindre/<code>, or a pasted
 * link): what the tontine is, then joining it, as on the web page.
 */
export default function InvitationScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { state } = useSession();
  const signedIn = state.status === 'signedIn';
  const preview = useLoader(`invitation:${code}`, async () => {
    try {
      return await api.request(`/invitations/${encodeURIComponent(code)}`, {
        schema: invitationPreviewSchema,
        auth: false,
      });
    } catch (error) {
      // Replaced, revoked or the list is closed: said plainly below.
      if (error instanceof ApiProblem && (error.status === 404 || error.status === 410)) {
        return null;
      }
      throw error;
    }
  });
  const { errors, busy, submit } = useSubmit();

  const join = () =>
    submit(async () => {
      const tontine = await api.request(`/invitations/${encodeURIComponent(code)}/accept`, {
        method: 'POST',
        schema: tontineSchema,
      });
      flash(`Bienvenue dans « ${tontine.name} »`);
      router.replace({ pathname: '/tontines/[id]', params: { id: tontine.id } });
    });

  return (
    <Screen edges={['bottom']} centered>
      <View style={styles.brand}>
        <CauriMark size={36} />
        <Text weight="extrabold" size={20}>
          Cauri
        </Text>
      </View>
      {preview.error !== undefined && <ErrorBanner>{preview.error}</ErrorBanner>}
      {preview.loading && <Loading />}
      {preview.data === null && (
        <>
          <EmptyState title="Ce lien ne fonctionne plus">
            Il a peut-être été remplacé, ou la liste des membres est fermée. Demandez un nouveau
            lien à l’organisateur·rice.
          </EmptyState>
          <Button
            variant="secondary"
            onPress={() => {
              router.replace('/');
            }}
          >
            Aller à l’accueil
          </Button>
        </>
      )}
      {preview.data && (
        <Card style={styles.card}>
          <View style={styles.center}>
            <Text size={15} color={colors.muted} style={styles.centerText}>
              <Text weight="semibold" size={15}>
                {preview.data.tontine.organizerName}
              </Text>{' '}
              vous invite à rejoindre
            </Text>
            <Title size={24}>{preview.data.tontine.name}</Title>
          </View>
          <View style={styles.grid}>
            {[
              ['Montant par tour', formatFcfa(preview.data.tontine.contributionAmount)],
              ['Fréquence', frequencyLabelFr(preview.data.tontine.frequency)],
              ['Début', formatDateFr(preview.data.tontine.startDate)],
              ['Membres', String(preview.data.tontine.memberCount)],
            ].map(([label, value]) => (
              <View key={label} style={styles.fact}>
                <Label>{label}</Label>
                <Text weight="semibold">{value}</Text>
              </View>
            ))}
          </View>
          {errors.error !== undefined && <ErrorBanner>{errors.error}</ErrorBanner>}
          {signedIn ? (
            <Button busy={busy} onPress={() => void join()}>
              Rejoindre la tontine
            </Button>
          ) : (
            <View style={styles.buttons}>
              <Button
                onPress={() => {
                  rememberInvitation(code);
                  router.push('/inscription');
                }}
              >
                Créer mon compte pour rejoindre
              </Button>
              <Button
                variant="secondary"
                onPress={() => {
                  rememberInvitation(code);
                  router.push('/connexion');
                }}
              >
                J’ai déjà un compte
              </Button>
            </View>
          )}
          <Label style={styles.centerText}>
            En rejoignant, vous vous engagez à verser le montant à chaque tour. Chaque paiement est
            confirmé par l’organisateur·rice et visible de tous.
          </Label>
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  card: { gap: 18, padding: 20 },
  center: { alignItems: 'center', gap: 4 },
  centerText: { textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  fact: {
    flexBasis: '45%',
    flexGrow: 1,
    gap: 2,
    borderRadius: radius.field,
    backgroundColor: colors.canvas,
    padding: 12,
  },
  buttons: { gap: 10 },
});
