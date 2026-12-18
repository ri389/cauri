import {
  dueIn,
  formatDateFr,
  memberListSchema,
  roundDetailSchema,
  tontineSchema,
  type RoundDetail,
} from '@cauri/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ReviewIcon } from '@/components/icons';
import { PayoutSheet } from '@/components/payout-sheet';
import {
  Beneficiary,
  ContributionRow,
  indexMembers,
  payPath,
  PayoutInfo,
  RoundBadge,
  RoundCounts,
  RoundProgress,
  reviewPath,
  type MemberIndex,
} from '@/components/round';
import { Button, Card, ErrorBanner, Label, Loading, Screen, Title } from '@/components/ui';
import { useApi } from '@/lib/use-api';

export default function RoundScreen() {
  const { id, roundId, verser } = useLocalSearchParams<{
    id: string;
    roundId: string;
    verser?: string;
  }>();
  const tontine = useApi(`/tontines/${id}`, tontineSchema);
  const round = useApi(`/rounds/${roundId}`, roundDetailSchema);
  const members = useApi(`/tontines/${id}/members`, memberListSchema);

  const error = tontine.error ?? round.error ?? members.error;
  const refreshing = tontine.refreshing || round.refreshing || members.refreshing;
  const refresh = async () => {
    await Promise.all([tontine.refresh(), round.refresh(), members.refresh()]);
  };

  return (
    <Screen edges={['bottom']} refreshing={refreshing} onRefresh={() => void refresh()}>
      <Stack.Screen options={{ title: tontine.data?.name ?? '' }} />
      {error !== undefined && <ErrorBanner>{error}</ErrorBanner>}
      {tontine.data && round.data ? (
        <Content
          tontineId={id}
          myMembershipId={tontine.data.myMembership.membershipId}
          organizer={
            tontine.data.myMembership.role === 'ORGANIZER' && tontine.data.status === 'ACTIVE'
          }
          round={round.data}
          members={indexMembers(members.data?.items)}
          openPayout={verser === '1'}
          onChanged={refresh}
        />
      ) : (
        error === undefined && <Loading />
      )}
    </Screen>
  );
}

function Content({
  tontineId,
  myMembershipId,
  organizer,
  round,
  members,
  openPayout,
  onChanged,
}: {
  tontineId: string;
  myMembershipId: string;
  organizer: boolean;
  round: RoundDetail;
  members: MemberIndex;
  openPayout: boolean;
  onChanged: () => Promise<void>;
}) {
  const [paying, setPaying] = useState(openPayout && organizer && round.fullyConfirmed);
  const toReview = round.contributions.some((c) => c.displayStatus !== 'CONFIRMED');
  return (
    <>
      <Card style={styles.card}>
        <View style={styles.between}>
          <View style={styles.grow}>
            <Title size={22}>Tour {round.number}</Title>
            <Label>
              Échéance {formatDateFr(round.dueDate, { weekday: true })}
              {!round.paidOut && ` · ${dueIn(round.dueDate)}`}
            </Label>
          </View>
          <RoundBadge round={round} />
        </View>
        <Beneficiary round={round} members={members} myMembershipId={myMembershipId} />
        <RoundProgress round={round} />
        <RoundCounts counts={round.counts} />
      </Card>

      <Card>
        <Title size={18}>Paiements des membres</Title>
        {organizer && !round.paidOut && toReview && (
          <Button
            variant="secondary"
            icon={ReviewIcon}
            onPress={() => {
              router.push(reviewPath(tontineId));
            }}
          >
            Valider des paiements
          </Button>
        )}
        <View>
          {round.contributions.map((contribution, index) => (
            <ContributionRow
              key={contribution.id}
              contribution={contribution}
              members={members}
              myMembershipId={myMembershipId}
              detailed
              last={index === round.contributions.length - 1}
              onDeclare={() => {
                router.push(payPath(tontineId, round.id));
              }}
            />
          ))}
        </View>
      </Card>

      <Card>
        <Title size={18}>Versement</Title>
        <PayoutInfo
          round={round}
          organizer={organizer}
          myMembershipId={myMembershipId}
          onPayout={() => {
            setPaying(true);
          }}
        />
      </Card>
      {organizer && round.fullyConfirmed && !round.paidOut && (
        <PayoutSheet
          visible={paying}
          round={round}
          onClose={() => {
            setPaying(false);
          }}
          onDone={onChanged}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16 },
  grow: { flex: 1 },
  between: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
});
