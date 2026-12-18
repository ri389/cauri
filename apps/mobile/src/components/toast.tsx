import { useEffect, useState, useSyncExternalStore } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius } from '@/theme';
import { CheckIcon } from './icons';
import { Text } from './ui';

/** The last message and a counter, so the same message twice shows twice. */
let current: { message: string; id: number } | null = null;
const listeners = new Set<() => void>();

/** Says an action worked ("Paiement confirmé"), as the web site's flash message. */
export function flash(message: string) {
  current = { message, id: (current?.id ?? 0) + 1 };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function hide(id: number) {
  if (current?.id !== id) return;
  current = null;
  for (const listener of listeners) listener();
}

/** Shown above everything, at the bottom; fades out after a few seconds. */
export function Toast() {
  const shown = useSyncExternalStore(subscribe, () => current);
  const insets = useSafeAreaInsets();
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!shown) return;
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => {
        hide(shown.id);
      });
    }, 3200);
    return () => {
      clearTimeout(timer);
    };
  }, [shown, opacity]);

  if (!shown) return null;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      style={[
        styles.toast,
        {
          bottom: insets.bottom + 24,
          opacity,
          transform: [
            { translateY: opacity.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
          ],
        },
      ]}
    >
      <CheckIcon size={20} color={colors.okBright} />
      <Text weight="medium" size={15} color={colors.white} style={styles.text}>
        {shown.message}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: radius.field,
    backgroundColor: colors.ink,
    paddingHorizontal: 16,
    paddingVertical: 12,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  text: { flex: 1 },
});
