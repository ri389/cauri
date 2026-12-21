import {
  createTontineBodySchema,
  frequencyUnitLabelFr,
  invitationSchema,
  tontineSchema,
} from '@cauri/contracts';
import {
  FREQUENCY_UNITS,
  MAX_FREQUENCY_INTERVAL,
  MAX_GRACE_PERIOD_DAYS,
  shortestPeriodDays,
  type CalendarDate,
  type Frequency,
  type FrequencyUnit,
} from '@cauri/domain';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { DateField, todayInBenin } from '@/components/date-field';
import { TextField } from '@/components/fields';
import { flash } from '@/components/toast';
import { Button, Card, ErrorBanner, Label, Screen, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { validate } from '@/lib/forms';
import { useSubmit } from '@/lib/use-submit';
import { colors, fonts, radius, TAP } from '@/theme';

const MIN_AMOUNT = 500;

/** "50000" → "50 000" while typing. */
function groupDigits(value: string): string {
  const digits = value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

const FREQUENCY_CHOICES = [
  { value: 'DAY', label: 'Quotidienne' },
  { value: 'WEEK', label: 'Hebdomadaire' },
  { value: 'MONTH', label: 'Mensuelle' },
  { value: 'CUSTOM', label: 'Personnalisée' },
] as const;
type FrequencyChoice = (typeof FREQUENCY_CHOICES)[number]['value'];

const MODES = [
  {
    value: 'RANDOM_DRAW',
    title: 'Tirage au sort',
    text: 'Un tirage que chaque membre peut vérifier.',
  },
  { value: 'MANUAL', title: 'Manuel', text: 'Vous choisissez l’ordre des membres.' },
] as const;
type Mode = (typeof MODES)[number]['value'];

export default function NewTontineScreen() {
  const { errors, setErrors, busy, submit } = useSubmit();
  const today = todayInBenin();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [choice, setChoice] = useState<FrequencyChoice>('MONTH');
  const [interval, setIntervalText] = useState('2');
  const [unit, setUnit] = useState<FrequencyUnit>('WEEK');
  const [startDate, setStartDate] = useState<CalendarDate | null>(null);
  const [mode, setMode] = useState<Mode>('RANDOM_DRAW');
  const [grace, setGrace] = useState(0);

  const frequency: Frequency =
    choice === 'CUSTOM' ? { unit, interval: Number(interval) || 0 } : { unit: choice, interval: 1 };
  // A contribution must be late before the next round is due.
  const graceMax = Math.max(0, Math.min(MAX_GRACE_PERIOD_DAYS, shortestPeriodDays(frequency) - 1));
  const graceDays = Math.min(grace, graceMax);
  const value = Number(amount.replace(/\D/g, '')) || 0;

  const onSubmit = () =>
    submit(async () => {
      const input = validate(createTontineBodySchema, {
        name,
        contributionAmount: amount === '' ? Number.NaN : value,
        frequency,
        startDate: startDate ?? '',
        payoutOrderMode: mode,
        gracePeriodDays: graceDays,
      });
      if (!input.ok) {
        setErrors(input.errors);
        return;
      }
      const tontine = await api.request('/tontines', {
        method: 'POST',
        body: input.data,
        schema: tontineSchema,
      });
      // Open the invitation link right away: inviting is the next step.
      await api.request(`/tontines/${tontine.id}/invitations`, {
        method: 'POST',
        schema: invitationSchema,
      });
      flash('Tontine créée. Invitez maintenant les membres.');
      router.replace({ pathname: '/tontines/[id]', params: { id: tontine.id } });
    });

  return (
    <Screen edges={['bottom']}>
      <Label style={styles.intro}>
        Vous pourrez inviter les membres juste après. Rien n’est définitif avant le démarrage.
      </Label>
      {errors.error !== undefined && <ErrorBanner>{errors.error}</ErrorBanner>}

      <TextField
        label="Nom de la tontine"
        value={name}
        onChangeText={setName}
        placeholder="Ex. : Famille Sanni"
        maxLength={80}
        autoCapitalize="sentences"
        error={errors.fields.name}
      />

      <View style={styles.field}>
        <Text weight="semibold" size={14}>
          Montant par tour
        </Text>
        <View
          style={[
            styles.amountBox,
            {
              borderColor:
                errors.fields.contributionAmount !== undefined ? colors.late : colors.field,
            },
          ]}
        >
          <TextInput
            value={amount}
            onChangeText={(text) => {
              setAmount(groupDigits(text));
            }}
            keyboardType="number-pad"
            inputMode="numeric"
            placeholder="Ex. : 10 000"
            placeholderTextColor={colors.field}
            selectionColor={colors.brand}
            accessibilityLabel="Montant par tour, en francs CFA"
            style={[styles.amountInput, amount === '' && styles.amountEmpty]}
          />
          <View
            style={[
              styles.currency,
              errors.fields.contributionAmount !== undefined && { borderLeftColor: colors.late },
            ]}
          >
            <Text weight="semibold">FCFA</Text>
          </View>
        </View>
        <Text
          size={13}
          color={errors.fields.contributionAmount !== undefined ? colors.late : colors.muted}
        >
          {errors.fields.contributionAmount ?? 'Entre 500 et 5 000 000 FCFA'}
        </Text>
      </View>

      <View style={styles.field} accessibilityRole="radiogroup" accessibilityLabel="Fréquence">
        <Text weight="semibold" size={14}>
          Fréquence
        </Text>
        <View style={styles.grid}>
          {FREQUENCY_CHOICES.map((option) => (
            <Chip
              key={option.value}
              label={option.label}
              selected={choice === option.value}
              onPress={() => {
                setChoice(option.value);
              }}
            />
          ))}
        </View>
        {choice === 'CUSTOM' && (
          <View style={styles.custom}>
            <View style={styles.customRow}>
              <Text weight="semibold">Tous les</Text>
              <TextInput
                value={interval}
                onChangeText={(text) => {
                  setIntervalText(text.replace(/\D/g, '').slice(0, 2));
                }}
                keyboardType="number-pad"
                inputMode="numeric"
                accessibilityLabel="Nombre"
                selectionColor={colors.brand}
                style={[
                  styles.interval,
                  errors.fields.frequency !== undefined && { borderColor: colors.late },
                ]}
              />
            </View>
            <View style={styles.units}>
              {FREQUENCY_UNITS.map((option) => (
                <Chip
                  key={option}
                  compact
                  label={frequencyUnitLabelFr(option, Number(interval) || 0)}
                  selected={unit === option}
                  onPress={() => {
                    setUnit(option);
                  }}
                />
              ))}
            </View>
            <Label>
              De 1 à {MAX_FREQUENCY_INTERVAL.DAY} jours, {MAX_FREQUENCY_INTERVAL.WEEK} semaines ou{' '}
              {MAX_FREQUENCY_INTERVAL.MONTH} mois. Ex. : tous les 10 jours.
            </Label>
          </View>
        )}
        {errors.fields.frequency !== undefined && (
          <Text weight="medium" size={13} color={colors.late}>
            {errors.fields.frequency}
          </Text>
        )}
      </View>

      <DateField
        label="Date de début"
        value={startDate}
        onChange={setStartDate}
        min={today}
        error={errors.fields.startDate}
        hint="Échéance du premier tour."
      />

      <View
        style={styles.field}
        accessibilityRole="radiogroup"
        accessibilityLabel="Ordre de passage"
      >
        <Text weight="semibold" size={14}>
          Ordre de passage
        </Text>
        {MODES.map((option) => {
          const selected = mode === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => {
                setMode(option.value);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              style={[styles.mode, selected ? styles.modeOn : styles.modeOff]}
            >
              <View style={[styles.radio, selected && styles.radioOn]}>
                {selected && <View style={styles.radioDot} />}
              </View>
              <View style={styles.grow}>
                <Text weight="semibold">{option.title}</Text>
                <Label>{option.text}</Label>
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.field}>
        <Text weight="semibold" size={14}>
          Délai de grâce
        </Text>
        {graceMax > 0 ? (
          <>
            <Stepper value={graceDays} max={graceMax} onChange={setGrace} />
            <Label>
              Temps accordé après l’échéance avant « En retard » (0 à {graceMax}{' '}
              {graceMax > 1 ? 'jours' : 'jour'}, moins qu’un tour).
            </Label>
          </>
        ) : (
          <Label>Aucun délai possible : un tour revient chaque jour.</Label>
        )}
        {errors.fields.gracePeriodDays !== undefined && (
          <Text weight="medium" size={13} color={colors.late}>
            {errors.fields.gracePeriodDays}
          </Text>
        )}
      </View>

      <Card style={styles.pot}>
        <Text weight="semibold" size={13} color={colors.brand}>
          Pot par tour
        </Text>
        <Text weight="bold" size={24} color={colors.brand}>
          {value >= MIN_AMOUNT ? `${groupDigits(String(value))} FCFA × membres` : '—'}
        </Text>
        <Text size={13} color={colors.brand}>
          Chaque membre verse le montant à chaque tour ; le pot s’ajuste à chaque nouveau membre.
        </Text>
      </Card>

      <Button busy={busy} onPress={() => void onSubmit()}>
        Créer la tontine
      </Button>
    </Screen>
  );
}

function Chip({
  label,
  selected,
  onPress,
  compact = false,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** Side by side on one row. */
  compact?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      style={[styles.chip, compact && styles.compact, selected ? styles.chipOn : styles.chipOff]}
    >
      <Text weight="semibold" size={15} color={selected ? colors.white : colors.brand}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Minus and plus around a number of days: no slider to drag. */
function Stepper({
  value,
  max,
  onChange,
}: {
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const step = (delta: number) => {
    onChange(Math.min(max, Math.max(0, value + delta)));
  };
  return (
    <View
      style={styles.stepper}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Délai de grâce"
      accessibilityValue={{ text: `${String(value)} ${value > 1 ? 'jours' : 'jour'}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => {
        step(event.nativeEvent.actionName === 'increment' ? 1 : -1);
      }}
    >
      <Pressable
        onPress={() => {
          step(-1);
        }}
        disabled={value === 0}
        style={styles.stepButton}
      >
        <Text weight="bold" size={22} color={value === 0 ? colors.line : colors.brand}>
          −
        </Text>
      </Pressable>
      <Text weight="semibold" size={17} style={styles.stepValue}>
        {value} {value > 1 ? 'jours' : 'jour'}
      </Text>
      <Pressable
        onPress={() => {
          step(1);
        }}
        disabled={value === max}
        style={styles.stepButton}
      >
        <Text weight="bold" size={22} color={value === max ? colors.line : colors.brand}>
          +
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: 15 },
  field: { gap: 8 },
  grow: { flex: 1 },
  amountBox: {
    minHeight: 50,
    flexDirection: 'row',
    overflow: 'hidden',
    borderRadius: radius.field,
    borderWidth: 1.5,
    backgroundColor: colors.white,
  },
  amountInput: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 0,
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.ink,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  amountEmpty: { fontFamily: fonts.regular, fontSize: 16 },
  currency: {
    justifyContent: 'center',
    borderLeftWidth: 1.5,
    borderLeftColor: colors.field,
    backgroundColor: colors.track,
    paddingHorizontal: 14,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: TAP + 4,
    flexGrow: 1,
    flexBasis: '45%',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.field,
    borderWidth: 1.5,
    paddingHorizontal: 10,
  },
  compact: { flexBasis: 0 },
  chipOn: { borderColor: colors.brand, backgroundColor: colors.brand },
  chipOff: { borderColor: colors.brand, backgroundColor: colors.white },
  custom: { gap: 10, paddingTop: 4 },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  interval: {
    width: 72,
    minHeight: 48,
    borderRadius: radius.field,
    borderWidth: 1.5,
    borderColor: colors.field,
    backgroundColor: colors.white,
    textAlign: 'center',
    fontFamily: fonts.semibold,
    fontSize: 17,
    color: colors.ink,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  units: { flexDirection: 'row', gap: 8 },
  mode: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.card,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  modeOn: { borderWidth: 2, borderColor: colors.brand },
  modeOff: { borderWidth: 1, borderColor: colors.line },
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
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: radius.field,
    borderWidth: 1.5,
    borderColor: colors.field,
    backgroundColor: colors.white,
  },
  stepButton: { width: 52, height: 48, alignItems: 'center', justifyContent: 'center' },
  stepValue: { minWidth: 90, textAlign: 'center', fontVariant: ['tabular-nums'] },
  pot: { gap: 4, borderColor: colors.brandLine, backgroundColor: colors.brandSoft },
});
