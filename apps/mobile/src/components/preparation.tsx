import {
  drawSchema,
  formatDateFr,
  formatFcfa,
  formatPhone,
  memberListSchema,
  plural,
  type Member,
  type Tontine,
} from '@cauri/contracts';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { api, ApiProblem } from '@/lib/api';
import { useLoader } from '@/lib/use-api';
import { useSubmit } from '@/lib/use-submit';
import { colors, radius, TAP } from '@/theme';
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, DiceIcon, ShieldIcon } from './icons';
import { InvitationCard } from './invitation-card';
import { MemberAvatar } from './member-avatar';
import { ConfirmSheet } from './sheet';
import { flash } from './toast';
import { Button, Card, ErrorBanner, IconButton, Label, Text, Title } from './ui';

const MIN_MEMBERS = 2;

/** A tontine that has not started: inviting, the members, the order, starting. */
export function Preparation({
  tontine,
  members,
  onChanged,
}: {
  tontine: Tontine;
  members: readonly Member[];
  onChanged: () => Promise<void>;
}) {
  const organizer = tontine.myMembership.role === 'ORGANIZER';
  const draft = tontine.status === 'DRAFT';
  const locked = tontine.status === 'MEMBERS_LOCKED';

  if (tontine.status === 'CANCELLED') {
    return (
      <View style={[styles.notice, { backgroundColor: colors.lateSoft }]}>
        <Text weight="semibold" color={colors.lateDeep}>
          Cette tontine a été annulée
        </Text>
        <Text size={14} color={colors.lateDeep}>
          Elle n’a jamais démarré : aucun paiement n’a été enregistré.
        </Text>
      </View>
    );
  }

  return (
    <>
      {!organizer && (
        <View style={[styles.notice, { backgroundColor: colors.waitSoft }]}>
          <Text weight="semibold" color={colors.waitDeep}>
            La tontine n’a pas encore démarré
          </Text>
          <Text size={14} color={colors.waitDeep}>
            {tontine.organizer.displayName} la démarrera quand tout le monde aura rejoint. Premier
            tour prévu le {formatDateFr(tontine.startDate)}.
          </Text>
        </View>
      )}
      {organizer && draft && <InvitationCard tontine={tontine} />}
      <MembersCard tontine={tontine} members={members} onChanged={onChanged} />
      {organizer && locked && (
        <OrderCard tontine={tontine} members={members} onChanged={onChanged} />
      )}
      {organizer && <StartCard tontine={tontine} members={members} onChanged={onChanged} />}
      <Button
        variant="link"
        icon={ShieldIcon}
        onPress={() => {
          router.push({ pathname: '/tontines/[id]/journal', params: { id: tontine.id } });
        }}
      >
        Journal de la tontine
      </Button>
    </>
  );
}

type Asking =
  | { kind: 'remove'; member: Member }
  | { kind: 'lock' }
  | { kind: 'unlock' }
  | { kind: 'leave' }
  | null;

function MembersCard({
  tontine,
  members,
  onChanged,
}: {
  tontine: Tontine;
  members: readonly Member[];
  onChanged: () => Promise<void>;
}) {
  const organizer = tontine.myMembership.role === 'ORGANIZER';
  const draft = tontine.status === 'DRAFT';
  const locked = tontine.status === 'MEMBERS_LOCKED';
  const enough = members.length >= MIN_MEMBERS;
  const [asking, setAsking] = useState<Asking>(null);
  const close = () => {
    setAsking(null);
  };

  return (
    <Card style={styles.card}>
      <View style={styles.between}>
        <Title size={18}>Membres</Title>
        <Label>{plural(members.length, 'membre')}</Label>
      </View>
      <View>
        {members.map((member, index) => {
          const me = member.membershipId === tontine.myMembership.membershipId;
          return (
            <View
              key={member.membershipId}
              style={[styles.row, index < members.length - 1 && styles.rowLine]}
            >
              <MemberAvatar
                name={member.displayName}
                userId={member.userId}
                avatarUpdatedAt={member.avatarUpdatedAt}
                size={36}
                me={me}
              />
              <View style={styles.grow}>
                <Text weight="medium" numberOfLines={1}>
                  {member.displayName}
                  {me && <Text color={colors.muted}> (vous)</Text>}
                </Text>
                {member.phone !== null && (
                  <Label style={styles.tabular}>{formatPhone(member.phone)}</Label>
                )}
                {member.role === 'ORGANIZER' && (
                  <Text weight="semibold" size={13} color={colors.brand}>
                    Organisateur·rice
                  </Text>
                )}
              </View>
              {member.role !== 'ORGANIZER' && organizer && draft && (
                <Button
                  variant="danger"
                  style={styles.small}
                  onPress={() => {
                    setAsking({ kind: 'remove', member });
                  }}
                >
                  Retirer
                </Button>
              )}
            </View>
          );
        })}
      </View>
      {organizer && draft && (
        <View style={styles.gap6}>
          <Button
            variant="secondary"
            icon={CheckIcon}
            disabled={!enough}
            onPress={() => {
              setAsking({ kind: 'lock' });
            }}
          >
            Valider la liste des membres
          </Button>
          {!enough && (
            <Label style={styles.centerText}>Il faut au moins {MIN_MEMBERS} membres.</Label>
          )}
        </View>
      )}
      {organizer && locked && (
        <Button
          variant="neutral"
          onPress={() => {
            setAsking({ kind: 'unlock' });
          }}
        >
          Rouvrir la liste
        </Button>
      )}
      {!organizer && draft && (
        <Button
          variant="danger"
          onPress={() => {
            setAsking({ kind: 'leave' });
          }}
        >
          Quitter la tontine
        </Button>
      )}

      <ConfirmSheet
        visible={asking?.kind === 'remove'}
        onClose={close}
        title={asking?.kind === 'remove' ? `Retirer ${asking.member.displayName} ?` : ''}
        confirmLabel="Retirer"
        danger
        onConfirm={async () => {
          if (asking?.kind !== 'remove') return;
          await api.request(`/tontines/${tontine.id}/members/${asking.member.membershipId}`, {
            method: 'DELETE',
          });
          flash(`${asking.member.displayName} a été retiré·e de la tontine`);
          await onChanged();
        }}
      >
        Cette personne ne fera plus partie des membres.
      </ConfirmSheet>
      <ConfirmSheet
        visible={asking?.kind === 'lock'}
        onClose={close}
        title="Valider la liste des membres ?"
        confirmLabel="Valider"
        onConfirm={async () => {
          await api.request(`/tontines/${tontine.id}/lock-members`, { method: 'POST' });
          flash('Liste des membres validée');
          await onChanged();
        }}
      >
        {tontine.payoutOrderMode === 'RANDOM_DRAW'
          ? 'Plus personne ne pourra rejoindre, et le tirage au sort sera engagé. Vous pourrez rouvrir la liste avant le démarrage.'
          : 'Plus personne ne pourra rejoindre. Vous choisirez ensuite l’ordre de passage, et pourrez rouvrir la liste avant le démarrage.'}
      </ConfirmSheet>
      <ConfirmSheet
        visible={asking?.kind === 'unlock'}
        onClose={close}
        title="Rouvrir la liste ?"
        confirmLabel="Rouvrir"
        onConfirm={async () => {
          await api.request(`/tontines/${tontine.id}/unlock-members`, { method: 'POST' });
          flash('Liste des membres rouverte');
          await onChanged();
        }}
      >
        {tontine.payoutOrderMode === 'RANDOM_DRAW'
          ? 'De nouveaux membres pourront rejoindre. Le tirage engagé sera annulé et refait à la prochaine validation.'
          : 'De nouveaux membres pourront rejoindre. L’ordre de passage sera à enregistrer de nouveau.'}
      </ConfirmSheet>
      <ConfirmSheet
        visible={asking?.kind === 'leave'}
        onClose={close}
        title="Quitter cette tontine ?"
        confirmLabel="Quitter"
        danger
        onConfirm={async () => {
          await api.request(`/tontines/${tontine.id}/leave`, { method: 'POST' });
          flash(`Vous avez quitté « ${tontine.name} »`);
          router.replace('/');
        }}
      >
        Vous ne ferez plus partie de ses membres.
      </ConfirmSheet>
    </Card>
  );
}

function OrderCard({
  tontine,
  members,
  onChanged,
}: {
  tontine: Tontine;
  members: readonly Member[];
  onChanged: () => Promise<void>;
}) {
  if (tontine.payoutOrderMode === 'RANDOM_DRAW') return <DrawCard tontine={tontine} />;
  const ordered = [...members].sort(
    (a, b) =>
      (a.payoutPosition ?? Number.MAX_SAFE_INTEGER) - (b.payoutPosition ?? Number.MAX_SAFE_INTEGER),
  );
  return (
    <Card style={styles.card}>
      <Title size={18}>Ordre de passage</Title>
      <Label>Le premier de la liste reçoit le pot du tour 1, et ainsi de suite.</Label>
      <OrderEditor tontineId={tontine.id} members={ordered} onChanged={onChanged} />
    </Card>
  );
}

/** Reorders members with up and down buttons (no dragging: works with screen readers). */
function OrderEditor({
  tontineId,
  members,
  onChanged,
}: {
  tontineId: string;
  members: readonly Member[];
  onChanged: () => Promise<void>;
}) {
  const [order, setOrder] = useState(members);
  const { errors, busy, submit } = useSubmit();
  const move = (index: number, delta: number) => {
    setOrder((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      if (item) next.splice(index + delta, 0, item);
      return next;
    });
  };
  return (
    <View style={styles.order}>
      {errors.error !== undefined && <ErrorBanner>{errors.error}</ErrorBanner>}
      {order.map((member, index) => (
        <View key={member.membershipId} style={styles.orderRow}>
          <Text weight="bold" style={styles.position}>
            {index + 1}
          </Text>
          <Text numberOfLines={1} style={styles.grow}>
            {member.displayName}
          </Text>
          <IconButton
            icon={ArrowUpIcon}
            bordered
            label={`Monter ${member.displayName}`}
            disabled={index === 0}
            onPress={() => {
              move(index, -1);
            }}
          />
          <IconButton
            icon={ArrowDownIcon}
            bordered
            label={`Descendre ${member.displayName}`}
            disabled={index === order.length - 1}
            onPress={() => {
              move(index, 1);
            }}
          />
        </View>
      ))}
      <Button
        variant="secondary"
        busy={busy}
        onPress={() =>
          void submit(async () => {
            await api.request(`/tontines/${tontineId}/payout-order`, {
              method: 'PUT',
              body: { membershipIds: order.map((member) => member.membershipId) },
              schema: memberListSchema,
            });
            flash('Ordre de passage enregistré');
            await onChanged();
          })
        }
      >
        Enregistrer cet ordre
      </Button>
    </View>
  );
}

function DrawCard({ tontine }: { tontine: Tontine }) {
  const draw = useLoader(`draw:${tontine.id}:${tontine.status}`, async () => {
    try {
      return await api.request(`/tontines/${tontine.id}/draw`, { schema: drawSchema });
    } catch (error) {
      if (error instanceof ApiProblem && error.status === 404) return null;
      throw error;
    }
  });
  return (
    <Card style={styles.card}>
      <View style={styles.titleRow}>
        <DiceIcon size={22} color={colors.brand} />
        <View style={styles.grow}>
          <Title size={18}>Tirage au sort</Title>
        </View>
      </View>
      {draw.error !== undefined && <ErrorBanner>{draw.error}</ErrorBanner>}
      {draw.data ? (
        <>
          <Label>
            Le tirage est engagé : son empreinte est publiée maintenant, avant le résultat. Au
            démarrage, la graine est révélée et chacun peut vérifier que l’ordre n’a pas été choisi.
          </Label>
          <View style={styles.hash}>
            <Text size={12} style={styles.mono} selectable>
              {draw.data.seedCommitment}
            </Text>
          </View>
          <Button
            variant="link"
            style={styles.start}
            onPress={() => {
              router.push({ pathname: '/tontines/[id]/tirage', params: { id: tontine.id } });
            }}
          >
            Comment ça marche ?
          </Button>
        </>
      ) : (
        draw.data === null && (
          <Label>Le tirage sera engagé quand la liste des membres sera validée.</Label>
        )
      )}
    </Card>
  );
}

function StartCard({
  tontine,
  members,
  onChanged,
}: {
  tontine: Tontine;
  members: readonly Member[];
  onChanged: () => Promise<void>;
}) {
  const [asking, setAsking] = useState<'start' | 'cancel' | null>(null);
  const locked = tontine.status === 'MEMBERS_LOCKED';
  // A manual order must be saved before starting; a draw is made by the server.
  const orderReady =
    tontine.payoutOrderMode === 'RANDOM_DRAW' || members.every((m) => m.payoutPosition !== null);
  const hint = !locked
    ? 'Validez d’abord la liste des membres.'
    : orderReady
      ? null
      : 'Enregistrez d’abord l’ordre de passage.';
  const close = () => {
    setAsking(null);
  };

  return (
    <>
      <Card style={styles.card}>
        <Title size={18}>Démarrer</Title>
        <Label>
          Premier tour le {formatDateFr(tontine.startDate)} · pot de {formatFcfa(tontine.potAmount)}{' '}
          par tour.
        </Label>
        <Button
          disabled={hint !== null}
          onPress={() => {
            setAsking('start');
          }}
        >
          Démarrer la tontine
        </Button>
        {hint !== null && <Label style={styles.centerText}>{hint}</Label>}
      </Card>
      <Button
        variant="danger"
        onPress={() => {
          setAsking('cancel');
        }}
      >
        Annuler la tontine
      </Button>
      <ConfirmSheet
        visible={asking === 'start'}
        onClose={close}
        title="Démarrer la tontine ?"
        confirmLabel="Démarrer"
        onConfirm={async () => {
          await api.request(`/tontines/${tontine.id}/start`, { method: 'POST' });
          flash('La tontine a démarré');
          await onChanged();
        }}
      >
        Les membres et l’ordre de passage seront définitifs.
      </ConfirmSheet>
      <ConfirmSheet
        visible={asking === 'cancel'}
        onClose={close}
        title="Annuler définitivement cette tontine ?"
        confirmLabel="Annuler la tontine"
        danger
        onConfirm={async () => {
          await api.request(`/tontines/${tontine.id}/cancel`, { method: 'POST' });
          flash('Tontine annulée');
          await onChanged();
        }}
      >
        Elle ne pourra plus démarrer. Cette action est définitive.
      </ConfirmSheet>
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  gap6: { gap: 6 },
  centerText: { textAlign: 'center' },
  tabular: { fontVariant: ['tabular-nums'] },
  start: { alignSelf: 'flex-start', marginVertical: -6, marginLeft: -8 },
  notice: { gap: 4, borderRadius: radius.card, padding: 14 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  small: { minHeight: TAP, paddingHorizontal: 14 },
  order: { gap: 8 },
  orderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 10,
    backgroundColor: colors.canvas,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 6,
  },
  position: { width: 24, textAlign: 'center', fontVariant: ['tabular-nums'] },
  hash: { borderRadius: radius.field, backgroundColor: colors.canvas, padding: 12 },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
});
