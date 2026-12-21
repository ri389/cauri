import {
  dueIn,
  formatFcfa,
  formatPhone,
  frequencyLabelFr,
  memberListSchema,
  plural,
  roleLabelsFr,
  roundListSchema,
  tontineBadge,
  tontineDashboardSchema,
  tontineSchema,
  type Member,
  type Tontine,
  type TontineDashboard,
} from '@cauri/contracts';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CheckIcon, DiceIcon, ShieldIcon } from '@/components/icons';
import { ReviewBanner } from '@/components/review-banner';
import { MemberAvatar } from '@/components/member-avatar';
import { Preparation } from '@/components/preparation';
import { CurrentRoundCard, indexMembers, RoundCard, type MemberIndex } from '@/components/round';
import { Segments } from '@/components/segments';
import {
  Button,
  Card,
  ErrorBanner,
  Label,
  Loading,
  Pill,
  ProgressBar,
  Screen,
  Stat,
  Text,
  Title,
} from '@/components/ui';
import { useApi } from '@/lib/use-api';
import { colors, radius, TAP } from '@/theme';

type View_ = 'dashboard' | 'rounds' | 'members';

export default function TontineScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [view, setView] = useState<View_>('dashboard');
  const tontine = useApi(`/tontines/${id}`, tontineSchema);
  const members = useApi(`/tontines/${id}/members`, memberListSchema);
  const started = tontine.data !== undefined && tontine.data.startedAt !== null;
  const dashboard = useApi(started ? `/tontines/${id}/dashboard` : null, tontineDashboardSchema);
  const rounds = useApi(started ? `/tontines/${id}/rounds` : null, roundListSchema);

  const error = tontine.error ?? members.error ?? dashboard.error ?? rounds.error;
  const refreshing = [tontine, members, dashboard, rounds].some((data) => data.refreshing);
  const onRefresh = () => {
    void Promise.all([tontine.refresh(), members.refresh(), dashboard.refresh(), rounds.refresh()]);
  };

  if (!tontine.data) {
    return (
      <Screen edges={['bottom']}>
        {tontine.error !== undefined ? <ErrorBanner>{tontine.error}</ErrorBanner> : <Loading />}
      </Screen>
    );
  }

  const data = tontine.data;
  const memberIndex = indexMembers(members.data?.items);
  const shown: View_ | null = started ? view : null;

  return (
    <Screen edges={['bottom']} refreshing={refreshing} onRefresh={onRefresh}>
      <Header tontine={data} />
      {started && (
        <Segments
          label="Vues de la tontine"
          value={view}
          onChange={setView}
          options={[
            { value: 'dashboard', label: 'Aperçu' },
            { value: 'rounds', label: 'Tours' },
            { value: 'members', label: 'Membres' },
          ]}
        />
      )}
      {error !== undefined && <ErrorBanner>{error}</ErrorBanner>}
      {!started &&
        (members.data ? (
          <Preparation
            tontine={data}
            members={members.data.items}
            onChanged={async () => {
              await Promise.all([tontine.refresh(), members.refresh()]);
            }}
          />
        ) : (
          members.error === undefined && <Loading />
        ))}
      {shown === 'dashboard' &&
        (dashboard.data ? (
          <Dashboard tontine={data} dashboard={dashboard.data} members={memberIndex} />
        ) : (
          dashboard.error === undefined && <Loading />
        ))}
      {shown === 'rounds' &&
        (rounds.data ? (
          <View style={styles.list}>
            {rounds.data.items.map((round) => (
              <RoundCard
                key={round.id}
                round={round}
                tontineId={data.id}
                myMembershipId={data.myMembership.membershipId}
                members={memberIndex}
              />
            ))}
          </View>
        ) : (
          rounds.error === undefined && <Loading />
        ))}
      {shown === 'members' &&
        (members.data ? (
          <Members tontine={data} members={members.data.items} />
        ) : (
          members.error === undefined && <Loading />
        ))}
    </Screen>
  );
}

function Header({ tontine }: { tontine: Tontine }) {
  const badge = tontineBadge(tontine.status);
  const organizer = tontine.myMembership.role === 'ORGANIZER';
  return (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <View style={styles.shrink}>
          <Title size={24}>{tontine.name}</Title>
        </View>
        <Pill tone={badge.tone}>{badge.label}</Pill>
      </View>
      <Label style={styles.subtitle}>
        {formatFcfa(tontine.contributionAmount)} ·{' '}
        {frequencyLabelFr(tontine.frequency).toLocaleLowerCase('fr')} ·{' '}
        {plural(tontine.memberCount, 'membre')} · organisée par{' '}
        {organizer ? 'vous' : tontine.organizer.displayName}
      </Label>
    </View>
  );
}

function Dashboard({
  tontine,
  dashboard,
  members,
}: {
  tontine: Tontine;
  dashboard: TontineDashboard;
  members: MemberIndex;
}) {
  const { currentRound: round, totals, myStanding: standing } = dashboard;
  const organizer = tontine.myMembership.role === 'ORGANIZER';
  const myMembershipId = tontine.myMembership.membershipId;
  const mine = round?.contributions.find((c) => c.membershipId === myMembershipId);
  // "À jour" only says nothing is late: a payment due now must still show.
  const dueNow = mine?.displayStatus === 'PENDING' && round ? round : null;

  return (
    <View style={styles.list}>
      {tontine.status === 'COMPLETED' && (
        <View style={[styles.notice, styles.noticeRow, { backgroundColor: colors.okSoft }]}>
          <CheckIcon size={22} color={colors.ok} />
          <View style={styles.shrink}>
            <Text weight="semibold" color={colors.okDeep}>
              Tontine terminée
            </Text>
            <Text size={14} color={colors.okDeep}>
              Les {totals.roundsTotal} tours ont été versés. Merci à tous les membres !
            </Text>
          </View>
        </View>
      )}
      {tontine.status === 'CANCELLED' && (
        <View style={[styles.notice, { backgroundColor: colors.lateSoft }]}>
          <Text weight="semibold" color={colors.lateDeep}>
            Cette tontine a été annulée
          </Text>
        </View>
      )}
      {organizer && tontine.status === 'ACTIVE' && (
        <ReviewBanner tontineId={tontine.id} count={dashboard.pendingReviewCount} />
      )}

      {round ? (
        <CurrentRoundCard
          round={round}
          roundsTotal={totals.roundsTotal}
          tontineId={tontine.id}
          myMembershipId={myMembershipId}
          organizer={organizer}
          members={members}
        />
      ) : (
        <Card>
          <Title size={18}>Pot par tour</Title>
          <Text weight="bold" size={30}>
            {formatFcfa(tontine.potAmount)}
          </Text>
        </Card>
      )}

      {standing && (
        <Card style={styles.gap16}>
          <Title size={18}>Ma situation</Title>
          <View style={styles.stats}>
            <Stat
              label="Mon tour"
              value={standing.payoutRoundNumber ? `Tour ${standing.payoutRoundNumber}` : '—'}
              hint={standing.hasReceivedPayout ? 'Pot reçu' : 'Pas encore reçu'}
              tone={standing.hasReceivedPayout ? 'ok' : undefined}
            />
            <Stat
              label="Déjà versé"
              value={formatFcfa(standing.confirmedAmount)}
              hint={plural(standing.confirmedCount, 'tour')}
            />
            <Stat
              label="Statut"
              value={!standing.upToDate ? 'En retard' : dueNow ? 'À payer' : 'À jour'}
              tone={!standing.upToDate ? 'late' : dueNow ? 'wait' : 'ok'}
              hint={
                dueNow && standing.upToDate
                  ? `Tour ${String(dueNow.number)} · ${dueIn(dueNow.dueDate)}`
                  : standing.declaredCount > 0
                    ? `${plural(standing.declaredCount, 'paiement')} en attente`
                    : undefined
              }
            />
            {standing.lateAmount > 0 && (
              <Stat label="À régulariser" value={formatFcfa(standing.lateAmount)} tone="late" />
            )}
          </View>
        </Card>
      )}

      <Card style={styles.gap12}>
        <Title size={18}>Totaux</Title>
        <View style={styles.total}>
          <Text size={14}>
            <Text weight="bold" size={14}>
              {formatFcfa(totals.collected)}
            </Text>{' '}
            <Text size={14} color={colors.muted}>
              collectés sur {formatFcfa(totals.expected)} attendus
            </Text>
          </Text>
          <ProgressBar
            confirmed={totals.collected}
            total={totals.expected}
            label="Montant collecté"
            thin
          />
        </View>
        <View style={styles.total}>
          <Text size={14}>
            <Text weight="bold" size={14}>
              {totals.roundsPaidOut} / {totals.roundsTotal}
            </Text>{' '}
            <Text size={14} color={colors.muted}>
              tours versés
            </Text>
          </Text>
          <ProgressBar
            confirmed={totals.roundsPaidOut}
            total={totals.roundsTotal}
            label="Tours versés"
            thin
            color={colors.brand}
          />
        </View>
        {totals.lateContributionCount > 0 && (
          <Text weight="semibold" size={14} color={colors.late}>
            {plural(totals.lateContributionCount, 'paiement')} en retard ·{' '}
            {formatFcfa(totals.lateAmount)}
          </Text>
        )}
      </Card>
    </View>
  );
}

function Members({ tontine, members }: { tontine: Tontine; members: readonly Member[] }) {
  const ordered = [...members].sort(
    (a, b) =>
      (a.payoutPosition ?? Number.MAX_SAFE_INTEGER) - (b.payoutPosition ?? Number.MAX_SAFE_INTEGER),
  );
  return (
    <View style={styles.list}>
      {ordered.map((member) => {
        const me = member.membershipId === tontine.myMembership.membershipId;
        const standing = member.standing;
        const phone = member.phone;
        return (
          <Card key={member.membershipId} style={styles.member}>
            <MemberAvatar
              name={member.displayName}
              userId={member.userId}
              avatarUpdatedAt={member.avatarUpdatedAt}
              size={44}
              me={me}
            />
            <View style={styles.shrink}>
              <Text weight="semibold" numberOfLines={1}>
                {member.displayName}
                {me && <Text color={colors.muted}> (vous)</Text>}
              </Text>
              {phone !== null &&
                (me ? (
                  <Label>{formatPhone(phone)}</Label>
                ) : (
                  // Tap to call: handy to remind someone of a payment.
                  <Pressable
                    onPress={() => void Linking.openURL(`tel:${phone}`)}
                    accessibilityRole="link"
                    accessibilityLabel={`Appeler ${member.displayName} au ${formatPhone(phone)}`}
                    hitSlop={8}
                    style={styles.call}
                  >
                    <Text weight="medium" size={13} color={colors.brand}>
                      {formatPhone(phone)}
                    </Text>
                  </Pressable>
                ))}
              <Label>
                {member.payoutPosition !== null && `Passe au tour ${String(member.payoutPosition)}`}
                {standing?.hasReceivedPayout && ' · a reçu le pot'}
                {member.role === 'ORGANIZER' && (
                  <Text weight="semibold" size={13} color={colors.brand}>
                    {member.payoutPosition !== null && ' · '}
                    {roleLabelsFr.ORGANIZER}
                  </Text>
                )}
              </Label>
            </View>
            {standing &&
              (standing.upToDate ? (
                <Pill tone="ok">À jour</Pill>
              ) : (
                <View style={styles.late}>
                  <Pill tone="late">En retard</Pill>
                  <Text weight="semibold" size={13} color={colors.late}>
                    {formatFcfa(standing.lateAmount)}
                  </Text>
                </View>
              ))}
          </Card>
        );
      })}
      <Button
        variant="secondary"
        icon={ShieldIcon}
        onPress={() => {
          router.push({ pathname: '/tontines/[id]/journal', params: { id: tontine.id } });
        }}
      >
        Journal de la tontine
      </Button>
      {tontine.payoutOrderMode === 'RANDOM_DRAW' && (
        <Button
          variant="secondary"
          icon={DiceIcon}
          onPress={() => {
            router.push({ pathname: '/tontines/[id]/tirage', params: { id: tontine.id } });
          }}
        >
          Voir le tirage au sort
        </Button>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  subtitle: { fontSize: 14 },
  shrink: { flexShrink: 1, flexGrow: 1 },
  list: { gap: 12 },
  gap12: { gap: 12 },
  gap16: { gap: 16 },
  stats: { flexDirection: 'row', flexWrap: 'wrap' },
  total: { gap: 6 },
  notice: { gap: 4, borderRadius: radius.card, padding: 14 },
  noticeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  call: { minHeight: TAP - 16, justifyContent: 'center', alignSelf: 'flex-start' },
  late: { alignItems: 'flex-end', gap: 4 },
});
