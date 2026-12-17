import {
  authResponseSchema,
  passwordResetBodySchema,
  passwordResetRequestBodySchema,
} from '@cauri/contracts';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { NewPasswordFields, PASSWORDS_DIFFER, PinInput, TextField } from '@/components/fields';
import { MailIcon } from '@/components/icons';
import { Button, Card, ErrorBanner, Notice, Screen, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { CHECK_FIELDS, validate } from '@/lib/forms';
import { useSession } from '@/lib/session';
import { useSubmit } from '@/lib/use-submit';

/**
 * A forgotten password, as on the web: a code goes by email to the account's
 * address, then the code and a new password sign in.
 */
export default function ForgottenPasswordScreen() {
  const params = useLocalSearchParams<{ compte?: string }>();
  const { signIn } = useSession();
  const { errors, setErrors, busy, submit } = useSubmit();
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [identifier, setIdentifier] = useState(params.compte ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [notice, setNotice] = useState<string>();

  const sendCode = (again: boolean) =>
    submit(async () => {
      // Sent as typed (address or number): the API tells which.
      const typed = identifier.trim();
      const input = validate(passwordResetRequestBodySchema, { identifier: typed });
      if (!input.ok) {
        setErrors(input.errors);
        return;
      }
      await api.request('/auth/password-reset/request', {
        method: 'POST',
        body: { identifier: typed },
        auth: false,
      });
      setNotice(
        again
          ? 'Si ce compte a une adresse e-mail, un nouveau code vient d’y être envoyé.'
          : undefined,
      );
      setStep('reset');
    });

  const reset = () =>
    submit(async () => {
      const body = {
        identifier: identifier.trim(),
        code: code.trim(),
        newPassword: password,
        clientType: 'MOBILE',
      } as const;
      const input = validate(passwordResetBodySchema, body);
      if (!input.ok) {
        setErrors(input.errors);
        return;
      }
      if (confirmation !== password) {
        setErrors({ error: CHECK_FIELDS, fields: { confirmPassword: PASSWORDS_DIFFER } });
        return;
      }
      await signIn(
        await api.request('/auth/password-reset/confirm', {
          method: 'POST',
          body,
          schema: authResponseSchema,
          auth: false,
        }),
      );
    });

  return (
    <Screen edges={['bottom']}>
      <Card style={styles.form}>
        {notice !== undefined && <Notice>{notice}</Notice>}
        {errors.error !== undefined && <ErrorBanner>{errors.error}</ErrorBanner>}
        {step === 'request' ? (
          <>
            <Text size={15}>
              Entrez l’adresse e-mail de votre compte : nous y enverrons un code pour choisir un
              nouveau mot de passe.
            </Text>
            <TextField
              label="Adresse e-mail de votre compte"
              value={identifier}
              onChangeText={setIdentifier}
              icon={MailIcon}
              placeholder="awa@exemple.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="username"
              hint="Vous pouvez aussi entrer votre numéro de téléphone."
              error={errors.fields.identifier}
            />
            <Button busy={busy} onPress={() => void sendCode(false)}>
              Recevoir un code par e-mail
            </Button>
          </>
        ) : (
          <>
            <Text size={15}>
              Si ce compte a une adresse e-mail confirmée, un code vient d’y être envoyé.
            </Text>
            <PinInput
              label="Code reçu par e-mail"
              value={code}
              onChangeText={setCode}
              hint="Il expire au bout de 15 minutes."
              error={errors.fields.code}
              autoFocus
            />
            <NewPasswordFields
              label="Nouveau mot de passe"
              password={password}
              confirmation={confirmation}
              onChangePassword={setPassword}
              onChangeConfirmation={setConfirmation}
              errors={errors.fields}
              field="newPassword"
            />
            <Button busy={busy} onPress={() => void reset()}>
              Changer le mot de passe
            </Button>
            <Button variant="link" disabled={busy} onPress={() => void sendCode(true)}>
              Renvoyer un code
            </Button>
          </>
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16, padding: 20 },
});
