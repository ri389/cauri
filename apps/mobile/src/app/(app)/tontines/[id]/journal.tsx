import {
  auditChainVerificationSchema,
  auditEventPageSchema,
  describeEvent,
  formatInstantFr,
  memberListSchema,
  type AuditEventDto,
  type JournalTone,
} from '@cauri/contracts';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AlertIcon, ShieldIcon } from '@/components/icons';
import { Button, Card, ErrorBanner, Label, Loading, Screen, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { useSubmit } from '@/lib/use-submit';
import { colors, radius } from '@/theme';

const DOTS: Readonly<Record<JournalTone, string>> = {
  ok: colors.okBright,
  wait: colors.waitBright,
  late: colors.lateDot,
  brand: colors.brand,
};

const PAGE = 50;

/** Everything that happened in the tontine, chained so that nothing can be altered. */
export default function JournalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const page = useApi(`/tontines/${id}/audit/events?limit=${String(PAGE)}`, auditEventPageSchema);
  const verification = useApi(`/tontines/${id}/audit/verification`, auditChainVerificationSchema);
  const members = useApi(`/tontines/${id}/members`, memberListSchema);
  // Older pages, below the first one, loaded on demand.
  const [older, setOlder] = useState<{ items: AuditEventDto[]; nextCursor: string | null }>();
  const more = useSubmit();

  const error = page.error ?? verification.error ?? members.error;
  const names = new Map(members.data?.items.map((m) => [m.membershipId, m.displayName]));
  const items = [...(page.data?.items ?? []), ...(older?.items ?? [])];
  const nextCursor = older ? older.nextCursor : (page.data?.nextCursor ?? null);

  return (
    <Screen
      edges={['bottom']}
      refreshing={page.refreshing || verification.refreshing}
      onRefresh={() => {
        setOlder(undefined);
        void Promise.all([page.refresh(), verification.refresh(), members.refresh()]);
      }}
    >
      {error !== undefined && <ErrorBanner>{error}</ErrorBanner>}
      {verification.data &&
        (verification.data.valid ? (
          <View style={[styles.notice, { backgroundColor: colors.okSoft }]}>
            <ShieldIcon size={22} color={colors.ok} />
            <View style={styles.grow}>
              <Text weight="semibold" color={colors.okDeep}>
                Journal intègre
              </Text>
              <Text size={14} color={colors.okDeep}>
                Les {verification.data.eventCount} événements sont chaînés : aucun n’a été modifié
                ni supprimé. Vérifié le {formatInstantFr(verification.data.verifiedAt)}.
              </Text>
            </View>
          </View>
        ) : (
          <View style={[styles.notice, { backgroundColor: colors.lateSoft }]}>
            <AlertIcon size={22} color={colors.lateDeep} />
            <View style={styles.grow}>
              <Text weight="semibold" color={colors.lateDeep}>
                Le journal a été altéré
              </Text>
              <Text size={14} color={colors.lateDeep}>
                La chaîne est rompue à l’événement n°{verification.data.brokenAtSeq}. Prévenez les
                autres membres.
              </Text>
            </View>
          </View>
        ))}
      {page.data ? (
        <Card style={styles.list}>
          {items.length === 0 && <Label>Aucun événement.</Label>}
          {items.map((event, index) => {
            const line = describeEvent(event, names);
            return (
              <View
                key={line.seq}
                style={[styles.event, index < items.length - 1 && styles.eventLine]}
              >
                <View style={[styles.dot, { backgroundColor: DOTS[line.tone] }]} />
                <View style={styles.grow}>
                  <Text size={15}>
                    {line.sentence.map((run, position) => (
                      <Text key={position} size={15} weight={run.strong ? 'semibold' : 'regular'}>
                        {run.text}
                      </Text>
                    ))}
                  </Text>
                  <Label>
                    {formatInstantFr(line.occurredAt)} · n°{line.seq}
                  </Label>
                </View>
              </View>
            );
          })}
        </Card>
      ) : (
        error === undefined && <Loading />
      )}
      {more.errors.error !== undefined && <ErrorBanner>{more.errors.error}</ErrorBanner>}
      {nextCursor !== null && (
        <Button
          variant="secondary"
          busy={more.busy}
          onPress={() =>
            void more.submit(async () => {
              const next = await api.request(
                `/tontines/${id}/audit/events?limit=${String(PAGE)}&cursor=${encodeURIComponent(nextCursor)}`,
                { schema: auditEventPageSchema },
              );
              setOlder({
                items: [...(older?.items ?? []), ...next.items],
                nextCursor: next.nextCursor,
              });
            })
          }
        >
          Événements plus anciens
        </Button>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0, gap: 2 },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderRadius: radius.card,
    padding: 14,
  },
  list: { gap: 0, paddingVertical: 4 },
  event: { flexDirection: 'row', gap: 12, paddingVertical: 12 },
  eventLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  dot: { width: 10, height: 10, marginTop: 7, borderRadius: 5 },
});
