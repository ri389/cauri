import {
  declarePaymentBodySchema,
  formatFcfa,
  payoutSchema,
  type RoundDetail,
} from '@cauri/contracts';
import type { PaymentMethod } from '@cauri/domain';
import * as Crypto from 'expo-crypto';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { validate } from '@/lib/forms';
import { useSubmit } from '@/lib/use-submit';
import { colors, radius } from '@/theme';
import { TextField } from './fields';
import { PaymentMethodPicker } from './payment-method';
import { Sheet } from './sheet';
import { flash } from './toast';
import { Button, ErrorBanner, Label, Text } from './ui';

/** The organizer records that the pot was handed to the round's beneficiary. */
export function PayoutSheet({
  visible,
  round,
  onClose,
  onDone,
}: {
  visible: boolean;
  round: RoundDetail;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const { errors, setErrors, busy, submit } = useSubmit();
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [reference, setReference] = useState('');
  // One key per form: a retry (double tap, flaky network) pays out once.
  const [idempotencyKey] = useState(() => Crypto.randomUUID());

  const close = () => {
    setErrors({ fields: {} });
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={`Verser le pot à ${round.beneficiary.displayName}`}
      locked={busy}
    >
      {errors.error !== undefined && <ErrorBanner>{errors.error}</ErrorBanner>}
      <View style={styles.amount}>
        <Label>Tour {round.number}</Label>
        <Text weight="bold" size={28}>
          {formatFcfa(round.expectedPot)}
        </Text>
      </View>
      <PaymentMethodPicker value={method} onChange={setMethod} label="Versé par" />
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
      <Label>
        À faire une fois l’argent remis au bénéficiaire. Ce versement ne pourra pas être annulé.
      </Label>
      <Button
        busy={busy}
        onPress={() =>
          void submit(async () => {
            const input = validate(declarePaymentBodySchema, { method, reference });
            if (!input.ok) {
              setErrors(input.errors);
              return;
            }
            const payout = await api.request(`/rounds/${round.id}/payout`, {
              method: 'POST',
              body: input.data,
              schema: payoutSchema,
              idempotencyKey,
            });
            flash(`Pot de ${formatFcfa(payout.amount)} versé (tour ${String(payout.roundNumber)})`);
            onClose();
            await onDone();
          })
        }
      >
        {`Confirmer le versement de ${formatFcfa(round.expectedPot)}`}
      </Button>
      <Button variant="neutral" disabled={busy} onPress={close}>
        Annuler
      </Button>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  amount: { borderRadius: radius.field, backgroundColor: colors.canvas, padding: 14 },
});
