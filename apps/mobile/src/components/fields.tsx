import { PASSWORD_RULES, RESET_CODE_LENGTH } from '@cauri/contracts';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { colors, fonts, radius, TAP } from '@/theme';
import { CheckIcon, EyeIcon, EyeOffIcon, type IconProps } from './icons';
import { Text } from './ui';

type FieldProps = Omit<TextInputProps, 'style' | 'onChangeText' | 'value'> & {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string | undefined;
  hint?: string | undefined;
  icon?: (props: IconProps) => ReactNode;
  /** A password: hidden, with a button to show it. */
  secret?: boolean;
  /** Shown under the field, before the error or hint. */
  after?: ReactNode;
};

function Note({ error, hint }: { error?: string | undefined; hint?: string | undefined }) {
  const note = error ?? hint;
  if (note === undefined) return null;
  return (
    <Text
      size={13}
      color={error === undefined ? colors.muted : colors.late}
      weight={error === undefined ? 'regular' : 'medium'}
      accessibilityLiveRegion={error === undefined ? 'none' : 'polite'}
    >
      {note}
    </Text>
  );
}

export function TextField({
  label,
  error,
  hint,
  icon: Icon,
  secret = false,
  after,
  onFocus,
  onBlur,
  ...props
}: FieldProps) {
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  const borderColor = error !== undefined ? colors.late : focused ? colors.brand : colors.field;
  return (
    <View style={styles.field}>
      <Text weight="semibold" size={14}>
        {label}
      </Text>
      <View style={[styles.box, { borderColor }]}>
        {Icon && <Icon size={20} color={focused ? colors.brand : colors.muted} />}
        <TextInput
          {...props}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          secureTextEntry={secret && !shown}
          autoCapitalize={secret ? 'none' : props.autoCapitalize}
          autoCorrect={secret ? false : props.autoCorrect}
          placeholderTextColor={colors.field}
          selectionColor={colors.brand}
          style={[styles.input, props.multiline === true && styles.multiline]}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
        />
        {secret && (
          <Pressable
            onPress={() => {
              setShown((value) => !value);
            }}
            accessibilityRole="button"
            accessibilityLabel={shown ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
            hitSlop={6}
            style={styles.eye}
          >
            {shown ? (
              <EyeOffIcon size={22} color={colors.muted} />
            ) : (
              <EyeIcon size={22} color={colors.muted} />
            )}
          </Pressable>
        )}
      </View>
      {after}
      <Note error={error} hint={hint} />
    </View>
  );
}

function Checklist({ items }: { items: readonly { label: string; met: boolean }[] }) {
  return (
    <View style={styles.checklist}>
      {items.map((item) => (
        <View
          key={item.label}
          style={styles.checkItem}
          accessible
          accessibilityLabel={`${item.label} : ${item.met ? 'oui' : 'pas encore'}`}
        >
          {item.met ? <CheckIcon size={16} color={colors.ok} /> : <View style={styles.checkDot} />}
          <Text size={13} color={item.met ? colors.ok : colors.muted}>
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * A new password and its confirmation, each with its conditions checked as
 * the user types. The rules are the API's (`PASSWORD_RULES`).
 */
export function NewPasswordFields({
  label = 'Mot de passe',
  password,
  confirmation,
  onChangePassword,
  onChangeConfirmation,
  errors,
  field = 'password',
}: {
  label?: string;
  password: string;
  confirmation: string;
  onChangePassword: (value: string) => void;
  onChangeConfirmation: (value: string) => void;
  errors: Partial<Record<string, string>>;
  /** Name of the password in the API's per-field errors. */
  field?: string;
}) {
  return (
    <>
      <TextField
        label={label}
        value={password}
        onChangeText={onChangePassword}
        secret
        autoComplete="new-password"
        textContentType="newPassword"
        error={errors[field]}
        after={
          // Shown from the first character: an empty field is not an error yet.
          password !== '' && (
            <Checklist
              items={PASSWORD_RULES.map((rule) => ({
                label: rule.labelFr,
                met: rule.test(password),
              }))}
            />
          )
        }
      />
      <TextField
        label="Confirmer le mot de passe"
        value={confirmation}
        onChangeText={onChangeConfirmation}
        secret
        autoComplete="new-password"
        textContentType="newPassword"
        // Once typed, the live message below already says whether it matches.
        error={confirmation === '' ? errors.confirmPassword : undefined}
        after={
          confirmation !== '' && (
            <Checklist
              items={[
                confirmation === password
                  ? { label: 'Les mots de passe correspondent', met: true }
                  : { label: 'Les mots de passe ne correspondent pas', met: false },
              ]}
            />
          )
        }
      />
    </>
  );
}

/** The message under the confirmation when the two passwords differ. */
export const PASSWORDS_DIFFER = 'Les deux mots de passe ne correspondent pas.';

/**
 * A one-time code typed in separate boxes, one per digit, as on the web.
 *
 * One real input (transparent, laid over the boxes) holds the value: pasting
 * the code, the keyboard's "code from email" suggestion, backspace and screen
 * readers all work as with a plain field. The boxes only draw it.
 */
export function PinInput({
  label,
  value,
  onChangeText,
  error,
  hint,
  autoFocus = false,
  length = RESET_CODE_LENGTH,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string | undefined;
  hint?: string | undefined;
  autoFocus?: boolean;
  length?: number;
}) {
  const [focused, setFocused] = useState(autoFocus);
  // The box the next digit goes in (the last one once the code is complete).
  const current = Math.min(value.length, length - 1);
  return (
    <View style={styles.field}>
      <Text weight="semibold" size={14}>
        {label}
      </Text>
      <View>
        <View
          style={styles.pinRow}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {Array.from({ length }, (_, index) => {
            const digit = value[index];
            const lit = focused && index === current;
            return (
              <View
                key={index}
                style={[
                  styles.pinBox,
                  digit !== undefined && styles.pinFilled,
                  error !== undefined && styles.pinError,
                  lit && (error !== undefined ? styles.pinLitError : styles.pinLit),
                ]}
              >
                {digit !== undefined ? (
                  <Text weight="bold" size={24}>
                    {digit}
                  </Text>
                ) : lit ? (
                  <View style={styles.caret} />
                ) : (
                  <View style={styles.dot} />
                )}
              </View>
            );
          })}
        </View>
        <TextInput
          value={value}
          onChangeText={(text) => {
            onChangeText(text.replace(/\D/g, '').slice(0, length));
          }}
          onFocus={() => {
            setFocused(true);
          }}
          onBlur={() => {
            setFocused(false);
          }}
          autoFocus={autoFocus}
          keyboardType="number-pad"
          inputMode="numeric"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={length}
          caretHidden
          contextMenuHidden={false}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          style={styles.pinInput}
        />
      </View>
      <Note error={error} hint={hint} />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  box: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: radius.field,
    borderWidth: 1.5,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    minHeight: 48,
    paddingVertical: 0,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
  },
  multiline: { minHeight: 92, paddingVertical: 12, textAlignVertical: 'top' },
  eye: {
    width: TAP,
    height: TAP,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -10,
  },
  checklist: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 2 },
  checkItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  checkDot: {
    width: 6,
    height: 6,
    marginHorizontal: 5,
    borderRadius: 3,
    backgroundColor: colors.field,
  },
  pinRow: { flexDirection: 'row', gap: 8 },
  pinBox: {
    height: 54,
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.field,
    borderWidth: 1.5,
    borderColor: '#b9c1bd',
    backgroundColor: colors.white,
  },
  pinFilled: { borderColor: colors.brandLine, backgroundColor: '#eef5f8' },
  pinError: { borderColor: colors.late, backgroundColor: '#fdf1f0' },
  pinLit: {
    borderColor: colors.brand,
    backgroundColor: colors.white,
    shadowColor: colors.brand,
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
    elevation: 2,
  },
  pinLitError: { borderColor: colors.late, elevation: 2 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(138,149,144,0.45)' },
  caret: { width: 2, height: 24, borderRadius: 1, backgroundColor: colors.brand },
  // Covers the boxes: taps focus it, the system draws nothing of it.
  pinInput: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    color: 'transparent',
    backgroundColor: 'transparent',
    opacity: 0.02,
    fontSize: 1,
  },
});
