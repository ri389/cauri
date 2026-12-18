import { useEffect, useState, type ReactNode } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSubmit } from '@/lib/use-submit';
import { colors, radius } from '@/theme';
import { Button, ErrorBanner, Text, Title } from './ui';

/**
 * A panel that rises from the bottom of the screen, over a dimmed backdrop:
 * the app's dialogs (no system alert). A tap on the backdrop or the back
 * button closes it, unless an action is running.
 */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  locked = false,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** While an action runs: the sheet stays open. */
  locked?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [rise] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!visible) return;
    rise.setValue(0);
    Animated.spring(rise, {
      toValue: 1,
      damping: 22,
      stiffness: 220,
      useNativeDriver: true,
    }).start();
  }, [visible, rise]);

  const close = () => {
    if (!locked) onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable
          style={styles.backdrop}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Fermer"
        />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 12) + 12 },
            {
              transform: [
                { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [400, 0] }) },
              ],
            },
          ]}
        >
          <View style={styles.handle} />
          <ScrollView
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            bounces={false}
          >
            <Title size={19}>{title}</Title>
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * Asks before an action: a message, the action and "Annuler". The action's
 * error, if any, is shown in the sheet, which stays open.
 */
export function ConfirmSheet({
  visible,
  onClose,
  title,
  children,
  confirmLabel,
  danger = false,
  onConfirm,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** Runs the action; the sheet closes when it succeeds. */
  onConfirm: () => Promise<void>;
}) {
  const { errors, setErrors, busy, submit } = useSubmit();
  return (
    <Sheet
      visible={visible}
      onClose={() => {
        setErrors({ fields: {} });
        onClose();
      }}
      title={title}
      locked={busy}
    >
      {errors.error !== undefined && <ErrorBanner>{errors.error}</ErrorBanner>}
      {typeof children === 'string' ? (
        <Text size={15} color={colors.inkSoft}>
          {children}
        </Text>
      ) : (
        children
      )}
      <SheetActions>
        <Button variant="neutral" disabled={busy} onPress={onClose} style={styles.action}>
          Annuler
        </Button>
        <Button
          variant={danger ? 'dangerSolid' : 'primary'}
          busy={busy}
          style={styles.action}
          onPress={() =>
            void submit(async () => {
              await onConfirm();
              onClose();
            })
          }
        >
          {confirmLabel}
        </Button>
      </SheetActions>
    </Sheet>
  );
}

/** Two buttons side by side at the bottom of a sheet. */
export function SheetActions({ children }: { children: ReactNode }) {
  return <View style={styles.actions}>{children}</View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(12, 24, 20, 0.45)',
  },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: colors.white,
    paddingTop: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.line,
  },
  body: { gap: 16, paddingHorizontal: 20, paddingTop: 14 },
  actions: { flexDirection: 'row', gap: 10, paddingTop: 4 },
  action: { flex: 1 },
});
