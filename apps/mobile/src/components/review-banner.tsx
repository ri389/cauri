import { plural } from '@cauri/contracts';
import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { colors, radius } from '@/theme';
import { CashIcon, ChevronIcon, ReviewIcon } from './icons';
import { reviewPath } from './round';
import { Text } from './ui';

/**
 * For the organizer: the payments waiting for their confirmation, or, when
 * there are none, the way to record cash received in person.
 */
export function ReviewBanner({
  tontineId,
  count,
  tontineName,
}: {
  tontineId: string;
  count: number;
  /** On the home screen, which tontine it is about. */
  tontineName?: string;
}) {
  const waiting = count > 0;
  const tint = waiting ? colors.waitDeep : colors.brand;
  return (
    <Pressable
      onPress={() => {
        router.push(reviewPath(tontineId));
      }}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.banner,
        waiting ? styles.waiting : styles.quiet,
        pressed && styles.pressed,
      ]}
    >
      {waiting ? <ReviewIcon size={24} color={tint} /> : <CashIcon size={24} color={tint} />}
      <Text size={15} color={tint} style={styles.text}>
        {waiting ? (
          <>
            <Text weight="semibold" size={15} color={tint}>
              {plural(count, 'paiement')} à valider
            </Text>
            {tontineName !== undefined && ` dans ${tontineName}`}
          </>
        ) : (
          <Text weight="semibold" size={15} color={tint}>
            Enregistrer un paiement en espèces
          </Text>
        )}
      </Text>
      <ChevronIcon size={20} color={tint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.card,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  waiting: { borderColor: colors.waitLine, backgroundColor: colors.waitSoft },
  quiet: { borderColor: colors.brandLine, backgroundColor: colors.brandSoft },
  pressed: { opacity: 0.8 },
  text: { flex: 1 },
});
