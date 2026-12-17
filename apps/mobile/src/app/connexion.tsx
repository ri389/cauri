import { authResponseSchema, loginBodySchema } from '@cauri/contracts';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { TextField } from '@/components/fields';
import { CauriMark, LockIcon, UserIcon } from '@/components/icons';
import { Button, Card, ErrorBanner, Label, Screen, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { validate } from '@/lib/forms';
import { useSession } from '@/lib/session';
import { useSubmit } from '@/lib/use-submit';
import { colors } from '@/theme';

export default function SignInScreen() {
  const { signIn } = useSession();
  const { errors, setErrors, busy, submit } = useSubmit();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const onSubmit = () =>
    submit(async () => {
      const body = { identifier: identifier.trim(), password, clientType: 'MOBILE' } as const;
      // Checked here for a clear message; the API reads the identifier as typed.
      const input = validate(loginBodySchema, body);
      if (!input.ok) {
        setErrors(input.errors);
        return;
      }
      await signIn(
        await api.request('/auth/login', {
          method: 'POST',
          body,
          schema: authResponseSchema,
          auth: false,
        }),
      );
    });

  return (
    <Screen centered edges={['top', 'bottom']}>
      <View style={styles.brand}>
        <CauriMark size={64} />
        <Text weight="extrabold" size={30} style={styles.name}>
          Cauri
        </Text>
        <Text color={colors.muted} style={styles.center}>
          Vos tontines, claires pour tout le monde.
        </Text>
      </View>

      <Card style={styles.form}>
        <Text weight="bold" size={20} accessibilityRole="header">
          Connexion
        </Text>
        {errors.error !== undefined && <ErrorBanner>{errors.error}</ErrorBanner>}
        <TextField
          label="Numéro ou adresse e-mail"
          value={identifier}
          onChangeText={setIdentifier}
          icon={UserIcon}
          placeholder="Ex. : 01 97 00 00 01"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          textContentType="username"
          keyboardType="email-address"
          returnKeyType="next"
          error={errors.fields.identifier}
        />
        <TextField
          label="Mot de passe"
          value={password}
          onChangeText={setPassword}
          icon={LockIcon}
          secret
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={() => void onSubmit()}
          error={errors.fields.password}
        />
        <Button
          variant="link"
          style={styles.forgot}
          onPress={() => {
            router.push({
              pathname: '/mot-de-passe-oublie',
              params: identifier.includes('@') ? { compte: identifier.trim() } : {},
            });
          }}
        >
          Mot de passe oublié ?
        </Button>
        <Button busy={busy} onPress={() => void onSubmit()}>
          Se connecter
        </Button>
      </Card>

      <View style={styles.signUp}>
        <Label>Pas encore de compte ?</Label>
        <Button
          variant="secondary"
          onPress={() => {
            router.push('/inscription');
          }}
        >
          Créer un compte
        </Button>
      </View>

      <Label style={styles.center}>
        Une tontine, c’est de la confiance. Cauri garde la trace de chaque paiement pour que tout le
        monde voie la même chose.
      </Label>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: 'center', gap: 6 },
  name: { letterSpacing: -0.5 },
  center: { textAlign: 'center' },
  form: { gap: 16, padding: 20 },
  forgot: { alignSelf: 'flex-end', marginTop: -8, marginBottom: -4 },
  signUp: { gap: 8 },
});
