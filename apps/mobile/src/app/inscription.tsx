import { authResponseSchema, registerBodySchema } from '@cauri/contracts';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { NewPasswordFields, PASSWORDS_DIFFER, PinInput, TextField } from '@/components/fields';
import { MailIcon, PhoneIcon } from '@/components/icons';
import { Button, Card, ErrorBanner, Label, Screen, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { CHECK_FIELDS, validate } from '@/lib/forms';
import { useSession } from '@/lib/session';
import { useSubmit } from '@/lib/use-submit';

const detailsSchema = registerBodySchema.omit({ code: true });

/**
 * Sign-up in two steps, as on the web: the details are checked and a code is
 * emailed; the code then creates the account and opens the session.
 */
export default function SignUpScreen() {
  const { signIn } = useSession();
  const { errors, setErrors, busy, submit } = useSubmit();
  const [step, setStep] = useState<'details' | 'code'>('details');
  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [code, setCode] = useState('');

  const details = () => {
    const input = validate(detailsSchema, {
      phone,
      email,
      password,
      firstName,
      lastName,
      clientType: 'MOBILE',
    });
    if (!input.ok) {
      setErrors(input.errors);
      return undefined;
    }
    if (confirmation !== password) {
      setErrors({ error: CHECK_FIELDS, fields: { confirmPassword: PASSWORDS_DIFFER } });
      return undefined;
    }
    return input.data;
  };

  const sendCode = () =>
    submit(async () => {
      const data = details();
      if (!data) return;
      await api.request('/auth/register/code', {
        method: 'POST',
        body: { phone: data.phone, email: data.email, firstName: data.firstName },
        auth: false,
      });
      setCode('');
      setStep('code');
    });

  const create = () =>
    submit(async () => {
      const data = details();
      if (!data) {
        // Only reachable if the details changed meanwhile: show them again.
        setStep('details');
        return;
      }
      const input = validate(registerBodySchema, { ...data, code });
      if (!input.ok) {
        setErrors(input.errors);
        return;
      }
      await signIn(
        await api.request('/auth/register', {
          method: 'POST',
          body: input.data,
          schema: authResponseSchema,
          auth: false,
        }),
      );
    });

  // An error about the details (number or address taken) sends back to them.
  const detailsError = ['phone', 'email', 'firstName', 'lastName', 'password'].some(
    (field) => errors.fields[field] !== undefined,
  );
  const showCode = step === 'code' && !detailsError;

  return (
    <Screen edges={['bottom']}>
      <Card style={styles.form}>
        {errors.error !== undefined && <ErrorBanner>{errors.error}</ErrorBanner>}
        {showCode ? (
          <>
            <Text size={15}>
              Un code vient d’être envoyé à{' '}
              <Text weight="semibold" size={15}>
                {email.trim()}
              </Text>
              . Saisissez-le pour créer votre compte.
            </Text>
            <PinInput
              label="Code reçu par e-mail"
              value={code}
              onChangeText={setCode}
              hint="Il expire au bout de 15 minutes."
              error={errors.fields.code}
              autoFocus
            />
            <Button busy={busy} onPress={() => void create()}>
              Créer mon compte
            </Button>
            <Button
              variant="link"
              onPress={() => {
                setErrors({ fields: {} });
                setStep('details');
              }}
            >
              Modifier mes informations ou renvoyer un code
            </Button>
          </>
        ) : (
          <>
            <TextField
              label="Nom"
              value={lastName}
              onChangeText={setLastName}
              placeholder="Ex. : Sanni"
              autoComplete="family-name"
              textContentType="familyName"
              autoCapitalize="words"
              error={errors.fields.lastName}
            />
            <TextField
              label="Prénom(s)"
              value={firstName}
              onChangeText={setFirstName}
              placeholder="Ex. : Rachidatou Ayélé"
              autoComplete="given-name"
              textContentType="givenName"
              autoCapitalize="words"
              error={errors.fields.firstName}
            />
            <TextField
              label="Numéro de téléphone"
              value={phone}
              onChangeText={setPhone}
              icon={PhoneIcon}
              placeholder="01 97 00 00 01"
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
              hint="Les membres de vos tontines vous paient sur ce numéro."
              error={errors.fields.phone}
            />
            <TextField
              label="Adresse e-mail"
              value={email}
              onChangeText={setEmail}
              icon={MailIcon}
              placeholder="awa@exemple.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              hint="Nous y enverrons un code pour la confirmer."
              error={errors.fields.email}
            />
            <NewPasswordFields
              password={password}
              confirmation={confirmation}
              onChangePassword={setPassword}
              onChangeConfirmation={setConfirmation}
              errors={errors.fields}
            />
            <Button busy={busy} onPress={() => void sendCode()}>
              Continuer
            </Button>
          </>
        )}
      </Card>
      <View style={styles.footer}>
        <Label style={styles.center}>
          En créant un compte, vous acceptez les conditions d’utilisation de Cauri.
        </Label>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16, padding: 20 },
  footer: { paddingHorizontal: 8 },
  center: { textAlign: 'center' },
});
