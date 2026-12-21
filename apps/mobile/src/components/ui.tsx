import type { Tone } from '@cauri/contracts';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text as NativeText,
  View,
  type StyleProp,
  type TextProps as NativeTextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { colors, fonts, radius, TAP, toneColors, type FontWeight } from '@/theme';
import { AlertIcon, type IconProps } from './icons';

type TextProps = NativeTextProps & { weight?: FontWeight; color?: string; size?: number };

/** Poppins text: on Android a custom font ignores `fontWeight`, so the family carries it. */
export function Text({
  weight = 'regular',
  color = colors.ink,
  size = 16,
  style,
  ...props
}: TextProps) {
  return (
    <NativeText
      {...props}
      style={[{ fontFamily: fonts[weight], color, fontSize: size, lineHeight: size * 1.45 }, style]}
    />
  );
}

export function Title({ children, size = 22 }: { children: ReactNode; size?: number }) {
  return (
    <Text weight="bold" size={size} accessibilityRole="header" style={styles.title}>
      {children}
    </Text>
  );
}

export function Label({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <Text size={13} color={colors.muted} style={style}>
      {children}
    </Text>
  );
}

/** A scrollable screen inside the safe area, with pull to refresh when given. */
export function Screen({
  children,
  refreshing,
  onRefresh,
  edges = ['top'],
  centered = false,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  edges?: Edge[];
  centered?: boolean;
}) {
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.content, centered && styles.centered]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing ?? false}
                onRefresh={onRefresh}
                tintColor={colors.brand}
                colors={[colors.brand]}
              />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Card({
  children,
  style,
  onPress,
  accessibilityLabel,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  if (!onPress) return <View style={[styles.card, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed, style]}
    >
      {children}
    </Pressable>
  );
}

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  const { text, background } = toneColors[tone];
  return (
    <View style={[styles.pill, { backgroundColor: background }]}>
      <Text weight="semibold" size={13} color={text} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

type Variant = 'primary' | 'secondary' | 'success' | 'danger' | 'dangerSolid' | 'neutral' | 'link';

const buttonColors: Record<
  Variant,
  { background: string; pressed: string; text: string; border?: string }
> = {
  primary: { background: colors.brand, pressed: colors.brandDark, text: colors.white },
  secondary: {
    background: colors.white,
    pressed: colors.brandSoft,
    text: colors.brand,
    border: colors.brand,
  },
  success: { background: colors.ok, pressed: colors.okDeep, text: colors.white },
  dangerSolid: { background: colors.late, pressed: colors.lateDeep, text: colors.white },
  danger: {
    background: colors.white,
    pressed: colors.lateSoft,
    text: colors.late,
    border: colors.dangerLine,
  },
  neutral: {
    background: colors.white,
    pressed: colors.canvas,
    text: colors.inkSoft,
    border: colors.field,
  },
  link: { background: 'transparent', pressed: colors.brandSoft, text: colors.brand },
};

export function Button({
  children,
  onPress,
  variant = 'primary',
  busy = false,
  disabled = false,
  icon: Icon,
  style,
}: {
  children: string;
  onPress: () => void;
  variant?: Variant;
  /** Shows a spinner and ignores taps while the action runs. */
  busy?: boolean;
  disabled?: boolean;
  icon?: (props: IconProps) => ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = buttonColors[variant];
  const off = disabled || busy;
  const text = disabled ? colors.faint : palette.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      style={({ pressed }) => [
        variant === 'link' ? styles.linkButton : styles.button,
        {
          backgroundColor:
            disabled &&
            (variant === 'primary' || variant === 'success' || variant === 'dangerSolid')
              ? '#dce2e0'
              : pressed
                ? palette.pressed
                : palette.background,
        },
        palette.border !== undefined && {
          borderWidth: 1.5,
          borderColor: disabled ? colors.field : palette.border,
        },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={text} />
      ) : (
        <>
          {Icon && <Icon size={20} color={text} />}
          <Text weight="semibold" color={text} style={styles.buttonText}>
            {children}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/** A square button with only an icon; the label is read by screen readers. */
export function IconButton({
  icon: Icon,
  label,
  onPress,
  disabled = false,
  color = colors.brand,
  bordered = false,
}: {
  icon: (props: IconProps) => ReactNode;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color?: string;
  /** With a light border, like a neutral button. */
  bordered?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      hitSlop={4}
      style={({ pressed }) => [
        styles.iconButton,
        bordered && styles.iconButtonBordered,
        pressed && { backgroundColor: colors.brandSoft },
      ]}
    >
      <Icon size={20} color={disabled ? colors.line : color} />
    </Pressable>
  );
}

/** A form's general error, read out by screen readers when it appears. */
export function ErrorBanner({ children }: { children: ReactNode }) {
  return (
    <View style={styles.errorBanner} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <AlertIcon size={20} color={colors.late} />
      <Text size={15} color={colors.lateDeep} style={styles.flex}>
        {children}
      </Text>
    </View>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <View style={styles.notice} accessibilityLiveRegion="polite">
      <Text size={15} color={colors.okDeep}>
        {children}
      </Text>
    </View>
  );
}

export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.empty}>
      <Text weight="semibold">{title}</Text>
      <Text size={15} color={colors.muted} style={styles.centerText}>
        {children}
      </Text>
    </View>
  );
}

/** Initials in a circle; the signed-in person's own is filled with the brand colour. */
export function Avatar({
  initials,
  size = 40,
  me = false,
}: {
  initials: string;
  size?: number;
  me?: boolean;
}) {
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size },
        me && { backgroundColor: colors.brand },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text weight="bold" size={Math.round(size * 0.35)} color={me ? colors.white : colors.brand}>
        {initials}
      </Text>
    </View>
  );
}

/** Confirmed (green) then declared (amber) shares of a total. */
export function ProgressBar({
  confirmed,
  declared = 0,
  total,
  label,
  thin = false,
  color = colors.okBright,
}: {
  confirmed: number;
  declared?: number;
  total: number;
  label: string;
  thin?: boolean;
  color?: string;
}) {
  const share = (value: number) => (total > 0 ? Math.min(100, (value / total) * 100) : 0);
  const done = share(confirmed);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(done) }}
      style={[styles.track, { height: thin ? 8 : 12 }]}
    >
      <View style={{ width: `${done}%`, backgroundColor: color }} />
      {declared > 0 && (
        <View style={{ width: `${share(declared)}%`, backgroundColor: colors.waitBright }} />
      )}
    </View>
  );
}

/** A label above a value, as in the "Ma situation" grid. */
export function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string | undefined;
  tone?: 'ok' | 'wait' | 'late' | undefined;
}) {
  const color = tone ? { ok: colors.ok, wait: colors.wait, late: colors.late }[tone] : colors.ink;
  return (
    <View style={styles.stat}>
      <Label>{label}</Label>
      <Text weight="bold" size={17} color={color}>
        {value}
      </Text>
      {hint !== undefined && <Label>{hint}</Label>}
    </View>
  );
}

export function Loading() {
  return (
    <View style={styles.loading} accessibilityLabel="Chargement">
      <ActivityIndicator size="large" color={colors.brand} />
    </View>
  );
}

export const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: 20, paddingBottom: 40, gap: 20 },
  centered: { flexGrow: 1, justifyContent: 'center' },
  title: { letterSpacing: -0.3 },
  card: {
    gap: 10,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    padding: 16,
  },
  cardPressed: { borderColor: colors.brandLine, backgroundColor: '#fbfcfc' },
  pill: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  button: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: radius.field,
    paddingHorizontal: 18,
  },
  linkButton: {
    minHeight: TAP,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.field,
    paddingHorizontal: 8,
  },
  buttonText: { textAlign: 'center' },
  iconButton: {
    width: TAP,
    height: TAP,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.field,
  },
  iconButtonBordered: {
    borderWidth: 1.5,
    borderColor: colors.field,
    backgroundColor: colors.white,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: radius.field,
    borderWidth: 1,
    borderColor: colors.lateLine,
    backgroundColor: colors.lateSoft,
    padding: 12,
  },
  notice: {
    borderRadius: radius.field,
    backgroundColor: colors.okSoft,
    padding: 12,
  },
  empty: {
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.card,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.line,
    padding: 24,
  },
  centerText: { textAlign: 'center' },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: '#dce9ee',
  },
  track: {
    flexDirection: 'row',
    overflow: 'hidden',
    borderRadius: radius.pill,
    backgroundColor: colors.track,
  },
  stat: { width: '50%', gap: 1, paddingRight: 8, paddingVertical: 6 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
});
