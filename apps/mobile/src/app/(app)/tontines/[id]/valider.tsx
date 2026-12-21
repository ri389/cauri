import {
  contributionSchema,
  formatDateFr,
  formatFcfa,
  formatInstantFr,
  memberListSchema,
  paymentMethodLabelsFr,
  pendingDeclarationListSchema,
  rejectDeclarationBodySchema,
  roundDetailSchema,
  roundListSchema,
  type Contribution,
  type PendingDeclaration,
} from '@cauri/contracts';
import * as Crypto from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { TextField } from '@/components/fields';
import { CashIcon, CheckIcon } from '@/components/icons';
import { MemberAvatar } from '@/components/member-avatar';
import { indexMembers, type MemberIndex } from '@/components/round';
import { ConfirmSheet, Sheet, SheetActions } from '@/components/sheet';
import { flash } from '@/components/toast';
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
import { api } from '@/lib/api';
import { validate } from '@/lib/forms';
import { useApi, useLoader } from '@/lib/use-api';
import { useSubmit } from '@/lib/use-submit';
import { colors } from '@/theme';

/** The organizer checks declared payments and records cash, as on the web. */
export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const pending = useApi(`/tontines/${id}/pending-declarations`, pendingDeclarationListSchema);
  const members = useApi(`/tontines/${id}/members`, memberListSchema);
  const rounds = useApi(`/tontines/${id}/rounds`, roundListSchema);

  // Cash can be recorded for the current round and anything due or overdue,
  // not for rounds further ahead.
  const current = rounds.data?.items.find((round) => !round.paidOut);
  const open = rounds.data?.items.filter(
    (round) =>
      !round.paidOut &&
      (round === current || round.urgency !== 'UPCOMING' || round.counts.LATE > 0),
  );
  const unpaid = useLoader(open ? open.map((round) => round.id).join(',') : null, async () => {
    const details = await Promise.all(
      (open ?? []).map((round) =>
        api.request(`/rounds/${round.id}`, { schema: roundDetailSchema }),
      ),
    );
    return details
      .flatMap((round) => round.contributions)
      .filter((c) => c.displayStatus === 'PENDING' || c.displayStatus === 'LATE');
  });

  const all = [pending, members, rounds, unpaid];
  const error = all.find((part) => part.error !== undefined)?.error;
  const refresh = async () => {
    await Promise.all(all.map((part) => part.refresh()));
  };
  const index = indexMembers(members.data?.items);

  return (
    <Screen
      edges={['bottom']}
      refreshing={all.some((part) => part.refreshing)}
      onRefresh={() => void refresh()}
    >
      {error !== undefined && <ErrorBanner>{error}</ErrorBanner>}
      {pending.data && unpaid.data ? (
        <>
          <View style={styles.section}>
            <Title size={18}>Déclarations à vérifier</Title>
            {pending.data.items.length === 0 ? (
              <EmptyState title="Tout est à jour">
                Aucun paiement n’attend votre confirmation.
              </EmptyState>
            ) : (
              pending.data.items.map((item) => (
                <DeclarationCard
                  key={item.declaration.id}
                  item={item}
                  members={index}
                  onDone={refresh}
                />
              ))
            )}
          </View>
          <CashCard unpaid={unpaid.data} members={index} onDone={refresh} />
        </>
      ) : (
        error === undefined && <Loading />
      )}
    </Screen>
  );
}

function DeclarationCard({
  item,
  members,
  onDone,
}: {
  item: PendingDeclaration;
  members: MemberIndex;
  onDone: () => Promise<void>;
}) {
  const { declaration, displayName } = item;
  const member = members.get(item.membershipId);
  const confirm = useSubmit();
  const [rejecting, setRejecting] = useState(false);

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <MemberAvatar
          name={displayName}
          userId={member?.userId}
          avatarUpdatedAt={member?.avatarUpdatedAt}
          size={40}
        />
        <View style={styles.grow}>
          <Text weight="semibold" numberOfLines={1}>
            {displayName}
          </Text>
          <Label>
            Tour {item.roundNumber} · échéance {formatDateFr(item.dueDate)}
          </Label>
        </View>
        {declaration.declaredLate && <Pill tone="late">En retard</Pill>}
      </View>
      <Text weight="bold" size={26} style={styles.amount}>
        {formatFcfa(declaration.amount)}
      </Text>
      <View style={styles.details}>
        <Detail label="Moyen" value={paymentMethodLabelsFr[declaration.method]} />
        {declaration.reference !== null && declaration.reference !== '' && (
          <Detail label="Référence" value={declaration.reference} />
        )}
        <Detail label="Déclaré le" value={formatInstantFr(declaration.declaredAt)} />
      </View>
      <Label>Vérifiez que vous avez bien reçu l’argent avant de confirmer.</Label>
      {confirm.errors.error !== undefined && <ErrorBanner>{confirm.errors.error}</ErrorBanner>}
      <View style={styles.buttons}>
        <Button
          variant="danger"
          style={styles.grow}
          disabled={confirm.busy}
          onPress={() => {
            setRejecting(true);
          }}
        >
          Rejeter
        </Button>
        <Button
          variant="success"
          style={styles.grow}
          busy={confirm.busy}
          onPress={() =>
            void confirm.submit(async () => {
              const contribution = await api.request(`/declarations/${declaration.id}/confirm`, {
                method: 'POST',
                schema: contributionSchema,
              });
              flash(`Paiement de ${contribution.displayName} confirmé`);
              await onDone();
            })
          }
        >
          Confirmer
        </Button>
      </View>
      <RejectSheet
        visible={rejecting}
        declarationId={declaration.id}
        name={displayName}
        onClose={() => {
          setRejecting(false);
        }}
        onDone={onDone}
      />
    </Card>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detail}>
      <Text size={14} color={colors.muted} style={styles.detailLabel}>
        {label}
      </Text>
      <Text weight="medium" size={14} style={styles.grow}>
        {value}
      </Text>
    </View>
  );
}

/** The reason is required: the member sees it next to their payment. */
function RejectSheet({
  visible,
  declarationId,
  name,
  onClose,
  onDone,
}: {
  visible: boolean;
  declarationId: string;
  name: string;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const { errors, setErrors, busy, submit } = useSubmit();
  const [reason, setReason] = useState('');
  const close = () => {
    setErrors({ fields: {} });
    onClose();
  };
  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={`Rejeter la déclaration de ${name}`}
      locked={busy}
    >
      {errors.error !== undefined && <ErrorBanner>{errors.error}</ErrorBanner>}
      <TextField
        label="Motif du rejet (obligatoire)"
        value={reason}
        onChangeText={setReason}
        placeholder="Ex. : je n’ai pas reçu le transfert."
        multiline
        maxLength={280}
        autoFocus
        error={errors.fields.reason}
        hint="Le membre verra ce motif à côté de son paiement."
      />
      <SheetActions>
        <Button variant="neutral" disabled={busy} onPress={close} style={styles.grow}>
          Annuler
        </Button>
        <Button
          variant="dangerSolid"
          busy={busy}
          style={styles.grow}
          onPress={() =>
            void submit(async () => {
              const input = validate(rejectDeclarationBodySchema, { reason });
              if (!input.ok) {
                setErrors(input.errors);
                return;
              }
              const contribution = await api.request(`/declarations/${declarationId}/reject`, {
                method: 'POST',
                body: input.data,
                schema: contributionSchema,
              });
              flash(`Déclaration de ${contribution.displayName} rejetée`);
              onClose();
              await onDone();
            })
          }
        >
          Rejeter
        </Button>
      </SheetActions>
    </Sheet>
  );
}

/** Money handed over in person: recorded as cash and confirmed at once. */
function CashCard({
  unpaid,
  members,
  onDone,
}: {
  unpaid: readonly Contribution[];
  members: MemberIndex;
  onDone: () => Promise<void>;
}) {
  const [chosen, setChosen] = useState<Contribution>();
  // One key per choice: a retry of the same recording is recorded once.
  const [idempotencyKey, setIdempotencyKey] = useState('');

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <CashIcon size={22} color={colors.brand} />
        <View style={styles.grow}>
          <Title size={18}>Paiement reçu en main propre ?</Title>
        </View>
      </View>
      {unpaid.length === 0 ? (
        <View style={styles.head}>
          <CheckIcon size={18} color={colors.muted} />
          <Label>Aucun paiement en attente pour le moment.</Label>
        </View>
      ) : (
        <>
          <Label>
            Touchez le membre qui vous a payé : le paiement est enregistré en espèces et confirmé
            directement.
          </Label>
          <View>
            {unpaid.map((contribution, position) => {
              const member = members.get(contribution.membershipId);
              return (
                <View
                  key={contribution.id}
                  style={[styles.row, position < unpaid.length - 1 && styles.rowLine]}
                >
                  <MemberAvatar
                    name={contribution.displayName}
                    userId={member?.userId}
                    avatarUpdatedAt={member?.avatarUpdatedAt}
                    size={36}
                  />
                  <View style={styles.grow}>
                    <Text weight="semibold" numberOfLines={1}>
                      {contribution.displayName}
                    </Text>
                    <Label>
                      Tour {contribution.roundNumber} · {formatFcfa(contribution.amountDue)}
                      {contribution.displayStatus === 'LATE' ? ' · en retard' : ''}
                    </Label>
                  </View>
                  <Button
                    variant="secondary"
                    style={styles.cashButton}
                    onPress={() => {
                      setIdempotencyKey(Crypto.randomUUID());
                      setChosen(contribution);
                    }}
                  >
                    Reçu
                  </Button>
                </View>
              );
            })}
          </View>
        </>
      )}
      <ConfirmSheet
        visible={chosen !== undefined}
        onClose={() => {
          setChosen(undefined);
        }}
        title="Paiement en espèces"
        confirmLabel="Enregistrer"
        onConfirm={async () => {
          if (!chosen) return;
          const contribution = await api.request(`/contributions/${chosen.id}/payments`, {
            method: 'POST',
            body: { method: 'CASH', reference: null },
            schema: contributionSchema,
            idempotencyKey,
          });
          flash(`Paiement de ${contribution.displayName} enregistré`);
          await onDone();
        }}
      >
        {chosen
          ? `Vous avez reçu ${formatFcfa(chosen.amountDue)} en espèces de ${chosen.displayName} pour le tour ${String(chosen.roundNumber)} ? Le paiement sera confirmé directement.`
          : ''}
      </ConfirmSheet>
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  card: { gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  amount: { fontVariant: ['tabular-nums'] },
  details: { gap: 2 },
  detail: { flexDirection: 'row', gap: 12 },
  detailLabel: { width: 84 },
  buttons: { flexDirection: 'row', gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  cashButton: { minHeight: 44, paddingHorizontal: 16 },
});
