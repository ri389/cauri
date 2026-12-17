import {
  contributionSchema,
  declarePaymentBodySchema,
  dueIn,
  formatDateFr,
  formatFcfa,
  formatPhone,
  memberListSchema,
  paymentMethodLabelsFr,
  roundDetailSchema,
  tontineSchema,
} from '@cauri/contracts';
import { PAYMENT_METHODS, type PaymentMethod } from '@cauri/domain';
import * as Clipboard from 'expo-clipboard';
import * as Crypto from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { TextField } from '@/components/fields';
import { CheckIcon, CopyIcon } from '@/components/icons';
import { Button, Card, ErrorBanner, Label, Loading, Screen, Text, Title } from '@/components/ui';
import { api } from '@/lib/api';
import { validate } from '@/lib/forms';
import { useApi } from '@/lib/use-api';
import { useSubmit } from '@/lib/use-submit';
import { colors, radius } from '@/theme';

/** Declaring a payment made to the organizer, as on the web. */
export default function DeclareScreen() {
  const { id, roundId } = useLocalSearchParams<{ id: string; roundId: string }>();
  const tontine = useApi(`/tontines/${id}`, tontineSchema);
  const round = useApi(`/rounds/${roundId}`, roundDetailSchema);
  const members = useApi(`/tontines/${id}/members`, memberListSchema);
  const error = tontine.error ?? round.error ?? members.error;

  if (!tontine.data || !round.data || !members.data) {
    return (
      <Screen edges={['bottom']}>
        {error !== undefined ? <ErrorBanner>{error}</ErrorBanner> : <Loading />}
      </Screen>
    );
  }

  const myMembershipId = tontine.data.myMembership.membershipId;
  const mine = round.data.contributions.find((c) => c.membershipId === myMembershipId);
  // Where the money goes: the organizer, unless that is the person paying.
  const organizer = members.data.items.find(
    (member) => member.role === 'ORGANIZER' && member.membershipId !== myMembershipId,
  );

  // Already declared or paid (e.g. declared from the web meanwhile): nothing to do.
  if (!mine || mine.displayStatus === 'CONFIRMED' || mine.displayStatus === 'DECLARED') {
    return (
      <Screen edges={['bottom']}>
        <Card>
          <Text>Ce paiement est déjà déclaré ou confirmé.</Text>
          <Button
            variant="secondary"
            onPress={() => {
              router.back();
            }}
          >
            Fermer
          </Button>
        </Card>
      </Screen>
    );
  }

  const late = mine.displayStatus === 'LATE';
  // Their number, to send Mobile Money to (none if they deleted their account).
  const payee =
    organizer && organizer.phone !== null
      ? { name: organizer.displayName, phone: organizer.phone }
      : null;
  return (
    <Screen edges={['bottom']}>
      <View>
        <Title size={20}>
          Tour {round.data.number} · pour {round.data.beneficiary.displayName}
        </Title>
      </View>
      <View style={styles.amountBox}>
        <Text weight="bold" size={30}>
          {formatFcfa(mine.amountDue)}
        </Text>
        <Text
          weight={late ? 'semibold' : 'regular'}
          size={14}
          color={late ? colors.late : colors.muted}
        >
          Échéance {formatDateFr(round.data.dueDate)} · {dueIn(round.data.dueDate)}
        </Text>
      </View>
      {payee && <OrganizerPhone name={payee.name} phone={payee.phone} />}
      <Label style={styles.steps}>
        {payee
          ? '2. Déclarez-le ici.'
          : 'Payez d’abord l’organisateur·rice (espèces ou Mobile Money), puis déclarez-le ici.'}{' '}
        Le paiement sera « En attente » jusqu’à sa confirmation.
      </Label>
      <DeclareForm contributionId={mine.id} amount={mine.amountDue} />
    </Screen>
  );
}

function OrganizerPhone({ name, phone }: { name: string; phone: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <View style={styles.organizer}>
      <Text weight="semibold" size={13} color={colors.brand}>
        1. Envoyez l’argent à l’organisateur·rice
      </Text>
      <View style={styles.organizerRow}>
        <View style={styles.shrink}>
          <Text weight="semibold" numberOfLines={1}>
            {name}
          </Text>
          <Text weight="semibold" size={18} style={styles.tabular}>
            {formatPhone(phone)}
          </Text>
        </View>
        <Button
          variant="secondary"
          icon={copied ? CheckIcon : CopyIcon}
          onPress={() => {
            // Mobile Money apps expect the local number, without +229.
            void Clipboard.setStringAsync(phone.replace(/^\+229/, '')).then(() => {
              setCopied(true);
            });
          }}
        >
          {copied ? 'Numéro copié' : 'Copier'}
        </Button>
      </View>
      <Label>En espèces, ou par Mobile Money à ce numéro.</Label>
    </View>
  );
}

function DeclareForm({ contributionId, amount }: { contributionId: string; amount: number }) {
  const { errors, setErrors, busy, submit } = useSubmit();
  const [method, setMethod] = useState<PaymentMethod>('MTN_MOMO');
  const [reference, setReference] = useState('');
  // One key per form: a retry (double tap, flaky network) is recorded once.
  const [idempotencyKey] = useState(() => Crypto.randomUUID());

  const onSubmit = () =>
    submit(async () => {
      const input = validate(declarePaymentBodySchema, { method, reference });
      if (!input.ok) {
        setErrors(input.errors);
        return;
      }
      await api.request(`/contributions/${contributionId}/declarations`, {
        method: 'POST',
        body: input.data,
        schema: contributionSchema,
        idempotencyKey,
      });
      router.back();
    });

  return (
    <Card style={styles.form}>
      {errors.error !== undefined && <ErrorBanner>{errors.error}</ErrorBanner>}
      <View
        style={styles.methods}
        accessibilityRole="radiogroup"
        accessibilityLabel="Moyen de paiement"
      >
        <Text weight="semibold" size={14}>
          Moyen de paiement
        </Text>
        {PAYMENT_METHODS.map((option) => {
          const selected = method === option;
          return (
            <Pressable
              key={option}
              onPress={() => {
                setMethod(option);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              style={[styles.method, selected ? styles.methodOn : styles.methodOff]}
            >
              <View style={[styles.radio, selected && styles.radioOn]}>
                {selected && <View style={styles.radioDot} />}
              </View>
              <Text weight={selected ? 'semibold' : 'medium'}>{paymentMethodLabelsFr[option]}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextField
        label="Référence de la transaction (facultatif)"
        value={reference}
        onChangeText={setReference}
        placeholder="Ex. : MP250104.1022.A07"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={64}
        error={errors.fields.reference}
      />
      <Button busy={busy} onPress={() => void onSubmit()}>
        {`Déclarer ${formatFcfa(amount)}`}
      </Button>
    </Card>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, flexGrow: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  steps: { fontSize: 14 },
  amountBox: { borderRadius: radius.field, backgroundColor: colors.white, padding: 14 },
  organizer: {
    gap: 8,
    borderRadius: radius.field,
    borderWidth: 1,
    borderColor: colors.brandLine,
    backgroundColor: colors.brandSoft,
    padding: 14,
  },
  organizerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  form: { gap: 16, padding: 20 },
  methods: { gap: 8 },
  method: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.field,
    paddingHorizontal: 14,
  },
  methodOn: { borderWidth: 2, borderColor: colors.brand, backgroundColor: colors.brandSoft },
  methodOff: { borderWidth: 1.5, borderColor: colors.field, backgroundColor: colors.white },
  radio: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.field,
  },
  radioOn: { borderColor: colors.brand },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brand },
});
