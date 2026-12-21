import {
  contributionBadge,
  dueIn,
  formatDateFr,
  formatFcfa,
  formatInstantFr,
  paymentMethodLabelsFr,
  urgencyBadge,
  type Contribution,
  type Member,
  type RoundDetail,
  type RoundSummary,
} from '@cauri/contracts';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { colors, radius } from '@/theme';
import { CashIcon, CheckIcon, ChevronIcon } from './icons';
import { MemberAvatar } from './member-avatar';
import { Button, Card, Label, Pill, ProgressBar, Text, Title } from './ui';

/** Members by membership id: names and photos for rounds and payments. */
export type MemberIndex = ReadonlyMap<string, Member>;

export function indexMembers(members: readonly Member[] | undefined): MemberIndex {
  return new Map((members ?? []).map((member) => [member.membershipId, member]));
}

export const roundPath = (tontineId: string, roundId: string, payout = false) =>
  ({
    pathname: '/tontines/[id]/tours/[roundId]',
    // `verser`: opens the payout form on arrival.
    params: payout ? { id: tontineId, roundId, verser: '1' } : { id: tontineId, roundId },
  }) as const;

export const reviewPath = (tontineId: string) =>
  ({ pathname: '/tontines/[id]/valider', params: { id: tontineId } }) as const;

export const payPath = (tontineId: string, roundId: string) =>
  ({
    pathname: '/tontines/[id]/tours/[roundId]/payer',
    params: { id: tontineId, roundId },
  }) as const;

/** Status of a round, as one pill. */
export function RoundBadge({ round }: { round: RoundSummary }) {
  if (round.paidOut) return <Pill tone="ok">Pot versé</Pill>;
  if (round.fullyConfirmed) return <Pill tone="info">Prêt à verser</Pill>;
  const badge = urgencyBadge(round.urgency);
  return <Pill tone={badge.tone}>{badge.label}</Pill>;
}

export function RoundProgress({ round }: { round: RoundSummary }) {
  return (
    <View style={styles.progress}>
      <View style={[styles.between, styles.wrap]}>
        <Text size={14}>
          <Text weight="bold" size={14} style={styles.amount}>
            {formatFcfa(round.collectedAmount)}
          </Text>{' '}
          <Text size={14} color={colors.muted}>
            sur {formatFcfa(round.expectedPot)}
          </Text>
        </Text>
        {round.declaredAmount > 0 && (
          <Text size={13} color={colors.wait}>
            + {formatFcfa(round.declaredAmount)} déclarés
          </Text>
        )}
      </View>
      <ProgressBar
        confirmed={round.collectedAmount}
        declared={round.declaredAmount}
        total={round.expectedPot}
        label={`Tour ${round.number} : montant confirmé`}
      />
    </View>
  );
}

/** "3 payés · 1 en attente · 1 en retard · 1 à payer", omitting zeros. */
export function RoundCounts({ counts }: { counts: RoundSummary['counts'] }) {
  const parts = [
    { count: counts.CONFIRMED, label: 'payés', dot: colors.okBright },
    { count: counts.DECLARED, label: 'en attente', dot: colors.waitBright },
    { count: counts.LATE, label: 'en retard', dot: colors.lateDot },
    { count: counts.PENDING, label: 'à payer', dot: colors.field },
  ].filter((part) => part.count > 0);
  return (
    <View style={styles.counts}>
      {parts.map((part) => (
        <View key={part.label} style={styles.count}>
          <View style={[styles.dot, { backgroundColor: part.dot }]} />
          <Text size={13} color={colors.muted}>
            <Text weight="bold" size={13}>
              {part.count}
            </Text>{' '}
            {part.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Who receives the pot of a round. */
export function Beneficiary({
  round,
  members,
  myMembershipId,
}: {
  round: RoundSummary;
  members: MemberIndex;
  myMembershipId: string;
}) {
  const me = round.beneficiary.membershipId === myMembershipId;
  const member = members.get(round.beneficiary.membershipId);
  return (
    <View style={styles.beneficiary}>
      <MemberAvatar
        name={round.beneficiary.displayName}
        userId={member?.userId}
        avatarUpdatedAt={member?.avatarUpdatedAt}
        size={44}
        me={me}
      />
      <View style={styles.grow}>
        <Label>Reçoit le pot</Label>
        <Text weight="semibold" numberOfLines={1}>
          {me ? 'Vous' : round.beneficiary.displayName}
        </Text>
      </View>
      <Text weight="bold" size={18} style={styles.amount}>
        {formatFcfa(round.expectedPot)}
      </Text>
    </View>
  );
}

/**
 * What the signed-in member has to do in this round, at the top of the card:
 * the main action of a member is not buried under the list of payments.
 */
export function MyPayment({
  round,
  tontineId,
  myMembershipId,
}: {
  round: RoundDetail;
  tontineId: string;
  myMembershipId: string;
}) {
  const mine = round.contributions.find((c) => c.membershipId === myMembershipId);
  if (!mine || mine.displayStatus === 'CONFIRMED') return null;
  if (mine.displayStatus === 'DECLARED') {
    return (
      <View style={[styles.box, { backgroundColor: colors.waitSoft }]}>
        <Text size={14} color={colors.waitDeep}>
          <Text weight="semibold" size={14} color={colors.waitDeep}>
            Votre paiement est déclaré.
          </Text>{' '}
          Il attend la confirmation de l’organisateur·rice.
        </Text>
      </View>
    );
  }
  const late = mine.displayStatus === 'LATE';
  return (
    <View
      style={[
        styles.box,
        styles.myPayment,
        late
          ? { borderColor: colors.lateLine, backgroundColor: colors.lateSoft }
          : { borderColor: colors.brandLine, backgroundColor: colors.brandSoft },
      ]}
    >
      <View style={styles.between}>
        <Text
          weight="semibold"
          size={14}
          color={late ? colors.lateDeep : colors.brand}
          style={styles.shrink}
        >
          Votre paiement · {dueIn(round.dueDate)}
        </Text>
        <Text weight="bold" size={18} style={styles.amount}>
          {formatFcfa(mine.amountDue)}
        </Text>
      </View>
      <Button
        onPress={() => {
          router.push(payPath(tontineId, round.id));
        }}
      >
        {`J’ai payé le tour ${String(round.number)}`}
      </Button>
    </View>
  );
}

/** Declarations of one payment: method, when, confirmed or rejected and why. */
function History({ contribution }: { contribution: Contribution }) {
  if (contribution.declarations.length === 0) {
    return <Label>Aucun paiement déclaré.</Label>;
  }
  return (
    <View style={styles.history}>
      {contribution.declarations.map((declaration) => {
        const rejected = declaration.status === 'REJECTED';
        return (
          <View key={declaration.id}>
            <Text size={13} color={rejected ? colors.muted : colors.ink}>
              {paymentMethodLabelsFr[declaration.method]}
              {declaration.reference ? ` · réf. ${declaration.reference}` : ''} · déclaré le{' '}
              {formatInstantFr(declaration.declaredAt)}
              {declaration.declaredLate && ' (en retard)'}
            </Text>
            {declaration.status === 'CONFIRMED' && declaration.reviewedAt && (
              <Text size={13} color={colors.ok}>
                Confirmé le {formatInstantFr(declaration.reviewedAt)}
                {declaration.reviewedBy ? ` par ${declaration.reviewedBy.displayName}` : ''}
              </Text>
            )}
            {rejected && (
              <Text weight="medium" size={13} color={colors.late}>
                Déclaration rejetée : « {declaration.rejectionReason} »
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

/** One member's payment in a round; with its history on the round's own screen. */
export function ContributionRow({
  contribution,
  members,
  myMembershipId,
  detailed = false,
  last = false,
  onDeclare,
}: {
  contribution: Contribution;
  members: MemberIndex;
  myMembershipId: string;
  detailed?: boolean;
  last?: boolean;
  /** Shown to the member whose payment this is, while it is due. */
  onDeclare?: (() => void) | undefined;
}) {
  const badge = contributionBadge(contribution.displayStatus);
  const me = contribution.membershipId === myMembershipId;
  const member = members.get(contribution.membershipId);
  const canDeclare =
    me && (contribution.displayStatus === 'PENDING' || contribution.displayStatus === 'LATE');
  return (
    <View style={[styles.row, !last && styles.rowLine]}>
      <MemberAvatar
        name={contribution.displayName}
        userId={member?.userId}
        avatarUpdatedAt={member?.avatarUpdatedAt}
        size={36}
        me={me}
      />
      <View style={[styles.grow, styles.rowBody]}>
        <View style={styles.between}>
          <Text weight={detailed ? 'semibold' : 'regular'} numberOfLines={1} style={styles.shrink}>
            {contribution.displayName}
            {me && <Text color={colors.muted}> (vous)</Text>}
          </Text>
          <Pill tone={badge.tone}>{badge.label}</Pill>
        </View>
        {detailed && <History contribution={contribution} />}
        {detailed && canDeclare && onDeclare && (
          <Button onPress={onDeclare}>{`J’ai payé ${formatFcfa(contribution.amountDue)}`}</Button>
        )}
      </View>
    </View>
  );
}

/** Payout of a round: done, or who will receive it and when. */
export function PayoutInfo({
  round,
  organizer,
  myMembershipId,
  onPayout,
}: {
  round: RoundDetail;
  organizer: boolean;
  myMembershipId: string;
  /** Opens the payout form (organizer, on the round's screen). */
  onPayout?: (() => void) | undefined;
}) {
  const toMe = round.beneficiary.membershipId === myMembershipId;
  if (round.payout) {
    return (
      <View style={[styles.box, styles.payout]}>
        <CheckIcon size={22} color={colors.ok} />
        <View style={styles.grow}>
          <Text weight="semibold" size={14} color={colors.ok}>
            {toMe
              ? `Pot de ${formatFcfa(round.payout.amount)} versé : vous l’avez reçu`
              : `Pot de ${formatFcfa(round.payout.amount)} versé à ${round.beneficiary.displayName}`}
          </Text>
          <Text size={14} color={colors.ok}>
            le {formatInstantFr(round.payout.paidAt)} · {paymentMethodLabelsFr[round.payout.method]}
            {round.payout.reference ? ` · réf. ${round.payout.reference}` : ''}
          </Text>
        </View>
      </View>
    );
  }
  const waiting = (
    <Label>
      {toMe ? 'Le pot vous sera versé' : `Le pot sera versé à ${round.beneficiary.displayName}`}{' '}
      quand tous les paiements seront confirmés.
    </Label>
  );
  if (!organizer || !onPayout) return waiting;
  if (!round.fullyConfirmed) {
    return (
      <View style={styles.payoutWait}>
        <Button icon={CashIcon} disabled onPress={onPayout}>
          Verser le pot
        </Button>
        <Label style={styles.centerText}>
          Possible quand les paiements de tous les membres sont confirmés.
        </Label>
      </View>
    );
  }
  return (
    <Button icon={CashIcon} onPress={onPayout}>
      {`Verser ${formatFcfa(round.expectedPot)} à ${toMe ? 'vous-même' : round.beneficiary.displayName}`}
    </Button>
  );
}

/** The current round, on the tontine's dashboard. */
export function CurrentRoundCard({
  round,
  roundsTotal,
  tontineId,
  myMembershipId,
  organizer,
  members,
}: {
  round: RoundDetail;
  roundsTotal: number;
  tontineId: string;
  myMembershipId: string;
  organizer: boolean;
  members: MemberIndex;
}) {
  return (
    <Card style={styles.card}>
      <View style={styles.between}>
        <View style={styles.grow}>
          <Title size={18}>
            Tour {round.number} sur {roundsTotal}
          </Title>
          <Label>
            Échéance {formatDateFr(round.dueDate)} · {dueIn(round.dueDate)}
          </Label>
        </View>
        <RoundBadge round={round} />
      </View>
      <Beneficiary round={round} members={members} myMembershipId={myMembershipId} />
      <MyPayment round={round} tontineId={tontineId} myMembershipId={myMembershipId} />
      <RoundProgress round={round} />
      <RoundCounts counts={round.counts} />
      <View>
        {round.contributions.map((contribution, index) => (
          <ContributionRow
            key={contribution.id}
            contribution={contribution}
            members={members}
            myMembershipId={myMembershipId}
            last={index === round.contributions.length - 1}
          />
        ))}
      </View>
      <PayoutInfo
        round={round}
        organizer={organizer}
        myMembershipId={myMembershipId}
        onPayout={() => {
          router.push(roundPath(tontineId, round.id, true));
        }}
      />
      <Button
        variant="link"
        style={styles.start}
        onPress={() => {
          router.push(roundPath(tontineId, round.id));
        }}
      >
        {`Détail du tour ${String(round.number)}`}
      </Button>
    </Card>
  );
}

/** A round in the list of rounds; opens the round. */
export function RoundCard({
  round,
  tontineId,
  myMembershipId,
  members,
}: {
  round: RoundSummary;
  tontineId: string;
  myMembershipId: string;
  members: MemberIndex;
}) {
  const me = round.beneficiary.membershipId === myMembershipId;
  const member = members.get(round.beneficiary.membershipId);
  return (
    <Card
      accessibilityLabel={`Tour ${String(round.number)}, pour ${me ? 'vous' : round.beneficiary.displayName}`}
      onPress={() => {
        router.push(roundPath(tontineId, round.id));
      }}
    >
      <View style={styles.between}>
        <View style={styles.grow}>
          <Text weight="semibold" size={17}>
            Tour {round.number}
          </Text>
          <Label>{formatDateFr(round.dueDate)}</Label>
        </View>
        <View style={styles.badgeRow}>
          <RoundBadge round={round} />
          <ChevronIcon size={20} color={colors.muted} />
        </View>
      </View>
      <View style={styles.forRow}>
        <MemberAvatar
          name={round.beneficiary.displayName}
          userId={member?.userId}
          avatarUpdatedAt={member?.avatarUpdatedAt}
          size={32}
          me={me}
        />
        <Text size={15} numberOfLines={1} style={styles.shrink}>
          <Text size={15} color={colors.muted}>
            Pour{' '}
          </Text>
          {me ? 'vous' : round.beneficiary.displayName}
        </Text>
      </View>
      <RoundProgress round={round} />
      <RoundCounts counts={round.counts} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16 },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  start: { alignSelf: 'flex-start', marginVertical: -8, marginLeft: -8 },
  amount: { fontVariant: ['tabular-nums'] },
  between: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginRight: -4 },
  progress: { gap: 6 },
  wrap: { flexWrap: 'wrap' },
  counts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4 },
  count: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  beneficiary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.field,
    backgroundColor: colors.canvas,
    padding: 12,
  },
  box: { borderRadius: radius.field, paddingHorizontal: 14, paddingVertical: 12 },
  myPayment: { gap: 12, borderWidth: 1 },
  payout: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: colors.okSoft,
  },
  history: { gap: 6 },
  payoutWait: { gap: 6 },
  centerText: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 10 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  rowBody: { gap: 6, paddingTop: 6 },
  forRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
