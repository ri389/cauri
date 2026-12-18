import {
  contributionBadge,
  daysUntil,
  dueIn,
  firstName,
  formatDateFr,
  formatFcfa,
  frequencyLabelFr,
  myDashboardSchema,
  plural,
  roleLabelsFr,
  selectDues,
  tontineBadge,
  tontineListSchema,
  type MyDue,
  type Tontine,
} from '@cauri/contracts';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ChevronIcon, LinkIcon, PlusIcon } from '@/components/icons';
import { JoinSheet } from '@/components/join-sheet';
import { ReviewBanner } from '@/components/review-banner';
import { payPath } from '@/components/round';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Label,
  Loading,
  Pill,
  Screen,
  Text,
  Title,
} from '@/components/ui';
import { takePendingInvitation } from '@/lib/invitations';
import { useSession, useUser } from '@/lib/session';
import { useApi } from '@/lib/use-api';
import { colors } from '@/theme';

export default function HomeScreen() {
  const user = useUser();
  const { reload } = useSession();

  // An invitation opened before signing in: back to it now.
  useEffect(() => {
    const code = takePendingInvitation();
    if (code !== null) router.push({ pathname: '/rejoindre/[code]', params: { code } });
  }, []);

  const dashboard = useApi('/me/dashboard', myDashboardSchema);
  const tontines = useApi('/tontines', tontineListSchema);

  const refreshing = dashboard.refreshing || tontines.refreshing;
  const onRefresh = () => {
    void Promise.all([dashboard.refresh(), tontines.refresh(), reload()]);
  };

  const error = dashboard.error ?? tontines.error;
  const ready = dashboard.data !== undefined && tontines.data !== undefined;

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      <Title size={26}>Bonjour, {firstName(user.firstName)}</Title>
      {error !== undefined && <ErrorBanner>{error}</ErrorBanner>}
      {!ready && error === undefined && <Loading />}
      {dashboard.data?.pendingReviews.map((review) => (
        <ReviewBanner
          key={review.tontineId}
          tontineId={review.tontineId}
          count={review.count}
          tontineName={review.tontineName}
        />
      ))}
      {dashboard.data && <Dues dues={dashboard.data.dues} />}
      {tontines.data && <MyTontines tontines={tontines.data.items} />}
    </Screen>
  );
}

function Dues({ dues }: { dues: readonly MyDue[] }) {
  const { shown, later } = selectDues(dues);
  if (shown.length === 0) return null;
  return (
    <View style={styles.section}>
      <Title size={18}>À payer</Title>
      {shown.map((due) => {
        const badge = contributionBadge(due.displayStatus);
        const days = daysUntil(due.dueDate);
        const late = due.displayStatus === 'LATE';
        const declared = due.displayStatus === 'DECLARED';
        return (
          <Card key={due.contributionId} style={late && styles.lateCard}>
            <View style={styles.row}>
              <View style={styles.grow}>
                <Text weight="semibold">{due.tontineName}</Text>
                <Label>
                  Tour {due.roundNumber} · échéance {formatDateFr(due.dueDate)}
                </Label>
              </View>
              <Pill tone={badge.tone}>{badge.label}</Pill>
            </View>
            <Text weight="bold" size={30} style={styles.amount}>
              {formatFcfa(due.amountDue)}
            </Text>
            {declared ? (
              <Label>Déclaré. En attente de confirmation par l’organisateur·rice.</Label>
            ) : (
              <>
                <Text
                  weight="semibold"
                  size={14}
                  color={late ? colors.late : days <= 3 ? colors.wait : colors.muted}
                >
                  {dueIn(due.dueDate)}
                </Text>
                <Button
                  onPress={() => {
                    router.push(payPath(due.tontineId, due.roundId));
                  }}
                >
                  J’ai payé
                </Button>
              </>
            )}
          </Card>
        );
      })}
      {later.map((group) => (
        <Button
          key={group.tontineId}
          variant="link"
          style={styles.start}
          onPress={() => {
            router.push({ pathname: '/tontines/[id]', params: { id: group.tontineId } });
          }}
        >
          {(group.count > 1
            ? `Voir les ${String(group.count)} tours suivants`
            : 'Voir le tour suivant') + (later.length > 1 ? ` · ${group.tontineName}` : '')}
        </Button>
      ))}
    </View>
  );
}

function MyTontines({ tontines }: { tontines: readonly Tontine[] }) {
  const [joining, setJoining] = useState(false);
  const join = (
    <Button
      variant="secondary"
      icon={LinkIcon}
      onPress={() => {
        setJoining(true);
      }}
    >
      Rejoindre avec un lien
    </Button>
  );
  return (
    <View style={styles.section}>
      <JoinSheet
        visible={joining}
        onClose={() => {
          setJoining(false);
        }}
      />
      <View style={styles.titleRow}>
        <Title size={18}>Mes tontines</Title>
        {tontines.length > 0 && (
          <Button
            variant="link"
            icon={PlusIcon}
            onPress={() => {
              router.push('/tontines/nouvelle');
            }}
          >
            Créer
          </Button>
        )}
      </View>
      {tontines.length === 0 ? (
        <>
          <EmptyState title="Aucune tontine pour l’instant">
            Ouvrez le lien d’invitation reçu sur WhatsApp, ou créez votre propre tontine.
          </EmptyState>
          <Button
            icon={PlusIcon}
            onPress={() => {
              router.push('/tontines/nouvelle');
            }}
          >
            Créer une tontine
          </Button>
          {join}
        </>
      ) : (
        tontines.map((tontine) => {
          const badge = tontineBadge(tontine.status);
          return (
            <Card
              key={tontine.id}
              accessibilityLabel={tontine.name}
              onPress={() => {
                router.push({ pathname: '/tontines/[id]', params: { id: tontine.id } });
              }}
            >
              <View style={styles.row}>
                <Text weight="semibold" size={17} style={styles.grow}>
                  {tontine.name}
                </Text>
                <Pill tone={badge.tone}>{badge.label}</Pill>
              </View>
              <Text weight="bold" size={18} style={styles.amount}>
                {formatFcfa(tontine.contributionAmount)}{' '}
                <Text size={18} color={colors.muted}>
                  · {frequencyLabelFr(tontine.frequency).toLocaleLowerCase('fr')}
                </Text>
              </Text>
              <View style={styles.row}>
                <Label style={styles.grow}>
                  {plural(tontine.memberCount, 'membre')}
                  {tontine.myMembership.role === 'ORGANIZER' && (
                    <Text weight="semibold" size={13} color={colors.brand}>
                      {' · '}
                      {roleLabelsFr.ORGANIZER}
                    </Text>
                  )}
                </Label>
                <ChevronIcon size={20} color={colors.muted} />
              </View>
            </Card>
          );
        })
      )}
      {tontines.length > 0 && join}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: -8,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  grow: { flex: 1 },
  start: { alignSelf: 'flex-start', marginLeft: -8 },
  amount: { fontVariant: ['tabular-nums'] },
  lateCard: { borderColor: colors.lateLine },
});
