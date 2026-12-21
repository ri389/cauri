import { drawSchema, formatInstantFr, type Draw } from '@cauri/contracts';
import { verifyDraw, type DrawRecord, type DrawVerification } from '@cauri/domain';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { AlertIcon, CheckIcon, ChevronIcon, DiceIcon, ShieldIcon } from '@/components/icons';
import { Button, Card, ErrorBanner, Label, Loading, Screen, Text, Title } from '@/components/ui';
import { api, ApiProblem } from '@/lib/api';
import { useLoader } from '@/lib/use-api';
import { colors, radius, TAP } from '@/theme';

const CHECK_LABELS: Readonly<Record<keyof DrawVerification['checks'], string>> = {
  algorithmSupported: 'Méthode de tirage connue',
  participantsHashMatches: 'La liste des participants est celle de l’engagement',
  seedMatchesCommitment: 'La graine correspond à l’empreinte publiée',
  resultOrderMatches: 'L’ordre de passage découle bien de la graine',
};

/** The random draw of the payout order, which every member can check on their phone. */
export default function DrawScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const draw = useLoader(`draw:${id}`, async () => {
    try {
      return await api.request(`/tontines/${id}/draw`, { schema: drawSchema });
    } catch (error) {
      if (error instanceof ApiProblem && error.status === 404) return null;
      throw error;
    }
  });

  return (
    <Screen edges={['bottom']} refreshing={draw.refreshing} onRefresh={() => void draw.refresh()}>
      {draw.error !== undefined && <ErrorBanner>{draw.error}</ErrorBanner>}
      {draw.loading && <Loading />}
      {draw.data === null && (
        <View style={styles.notice}>
          <Text weight="semibold" color={colors.waitDeep}>
            Pas encore de tirage
          </Text>
          <Text size={14} color={colors.waitDeep}>
            Il sera engagé quand l’organisateur·rice validera la liste des membres.
          </Text>
        </View>
      )}
      {draw.data && (
        <Card style={styles.card}>
          <Title size={18}>Ordre de passage</Title>
          {draw.data.seed !== null && draw.data.resultOrder !== null ? (
            <Verifier
              record={{
                algorithm: draw.data.algorithm,
                participants: draw.data.participants,
                participantsHash: draw.data.participantsHash,
                seedCommitment: draw.data.seedCommitment,
                seed: draw.data.seed,
                resultOrder: draw.data.resultOrder,
              }}
            />
          ) : (
            <Label>
              Le tirage est engagé : l’ordre sera connu au démarrage de la tontine. D’ici là,
              personne ne le connaît, pas même l’organisateur·rice.
            </Label>
          )}
        </Card>
      )}
      {draw.data !== undefined && <HowItWorks draw={draw.data} />}
    </Screen>
  );
}

/** The drawn order, and the draw computed again on the phone. */
function Verifier({ record }: { record: DrawRecord }) {
  const [result, setResult] = useState<DrawVerification | null>(null);
  const names = new Map(record.participants.map((p) => [p.membershipId, p.displayName]));
  return (
    <View style={styles.card}>
      <View style={styles.list}>
        {record.resultOrder.map((membershipId, index) => (
          <View key={membershipId} style={styles.orderRow}>
            <Text size={14} color={colors.muted} style={styles.round}>
              Tour {index + 1}
            </Text>
            <Text style={styles.grow} numberOfLines={1}>
              {names.get(membershipId) ?? 'Membre'}
            </Text>
          </View>
        ))}
      </View>
      {result === null ? (
        <Button
          variant="secondary"
          icon={ShieldIcon}
          onPress={() => {
            setResult(verifyDraw(record));
          }}
        >
          Vérifier le tirage
        </Button>
      ) : (
        <View
          accessibilityRole="alert"
          style={[
            styles.result,
            { backgroundColor: result.valid ? colors.okSoft : colors.lateSoft },
          ]}
        >
          <View style={styles.titleRow}>
            {result.valid ? (
              <CheckIcon size={20} color={colors.ok} />
            ) : (
              <AlertIcon size={20} color={colors.lateDeep} />
            )}
            <Text weight="semibold" color={result.valid ? colors.ok : colors.lateDeep}>
              {result.valid ? 'Tirage vérifié' : 'Le tirage ne correspond pas'}
            </Text>
          </View>
          {(Object.keys(CHECK_LABELS) as (keyof DrawVerification['checks'])[]).map((key) => (
            <View key={key} style={styles.check}>
              {result.checks[key] ? (
                <CheckIcon size={16} color={colors.ok} />
              ) : (
                <AlertIcon size={16} color={colors.lateDeep} />
              )}
              <Text
                size={14}
                color={result.valid ? colors.ok : colors.lateDeep}
                style={styles.grow}
              >
                {CHECK_LABELS[key]}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function HowItWorks({ draw }: { draw: Draw | null }) {
  const [open, setOpen] = useState(false);
  return (
    <Card style={styles.card}>
      <View style={styles.titleRow}>
        <DiceIcon size={22} color={colors.brand} />
        <View style={styles.grow}>
          <Title size={18}>Un tirage que chacun peut vérifier</Title>
        </View>
      </View>
      {[
        'À la validation des membres, Cauri tire une graine secrète et publie son empreinte (engagement).',
        'Au démarrage, la graine est révélée : l’ordre de passage en découle.',
        'Votre téléphone refait le calcul : si l’empreinte et l’ordre correspondent, personne n’a pu choisir le résultat.',
      ].map((step, index) => (
        <View key={step} style={styles.step}>
          <Text weight="bold" color={colors.brand} style={styles.stepNumber}>
            {index + 1}.
          </Text>
          <Text size={15} style={styles.grow}>
            {step}
          </Text>
        </View>
      ))}
      {draw !== null && (
        // The raw values matter to the curious, not to every member: folded.
        <View style={styles.details}>
          <Pressable
            onPress={() => {
              setOpen((value) => !value);
            }}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            style={styles.summary}
          >
            <Text weight="semibold" size={14} color={colors.brand}>
              Détails techniques
            </Text>
            <View style={open && styles.rotated}>
              <ChevronIcon size={18} color={colors.brand} />
            </View>
          </Pressable>
          {open && (
            <View style={styles.technical}>
              <Technical
                label={`Empreinte publiée le ${formatInstantFr(draw.committedAt)}`}
                value={draw.seedCommitment}
              />
              {draw.seed !== null && (
                <Technical
                  label={`Graine révélée${draw.revealedAt ? ` le ${formatInstantFr(draw.revealedAt)}` : ''}`}
                  value={draw.seed}
                />
              )}
            </View>
          )}
        </View>
      )}
    </Card>
  );
}

function Technical({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.gap4}>
      <Label>{label}</Label>
      <View style={styles.code}>
        <Text size={12} style={styles.mono} selectable>
          {value}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  gap4: { gap: 4 },
  list: { gap: 6 },
  notice: { gap: 4, borderRadius: radius.card, backgroundColor: colors.waitSoft, padding: 14 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  orderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 10,
    backgroundColor: colors.canvas,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  round: { width: 56, fontVariant: ['tabular-nums'] },
  result: { gap: 8, borderRadius: radius.field, paddingHorizontal: 14, paddingVertical: 12 },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  step: { flexDirection: 'row', gap: 8 },
  stepNumber: { width: 20 },
  details: { borderRadius: radius.field, borderWidth: 1, borderColor: colors.line },
  summary: {
    minHeight: TAP,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  rotated: { transform: [{ rotate: '90deg' }] },
  technical: { gap: 12, paddingHorizontal: 14, paddingBottom: 14 },
  code: { borderRadius: radius.field, backgroundColor: colors.canvas, padding: 12 },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
});
