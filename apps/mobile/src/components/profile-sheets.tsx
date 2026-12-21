import {
  AVATAR_MAX_BYTES,
  AVATAR_MEDIA_TYPES,
  changeEmailBodySchema,
  changePasswordBodySchema,
  changePhoneBodySchema,
  confirmEmailBodySchema,
  deleteAccountBodySchema,
  errorMessageFr,
  updateMeBodySchema,
  userSchema,
  type User,
} from '@cauri/contracts';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { View } from 'react-native';
import { api, ApiProblem } from '@/lib/api';
import { validate, type FormErrors } from '@/lib/forms';
import { useSession } from '@/lib/session';
import { useSubmit } from '@/lib/use-submit';
import { NewPasswordFields, PASSWORDS_DIFFER, PinInput, TextField } from './fields';
import { CameraIcon, LockIcon, MailIcon, PhoneIcon, TrashIcon, UserIcon } from './icons';
import { Sheet, SheetActions } from './sheet';
import { flash } from './toast';
import { Button, ErrorBanner, Label, Text } from './ui';

/** A wrong current password is said under the password field, as on the web. */
function wrongPassword(errors: FormErrors): FormErrors {
  if (errors.error !== errorMessageFr('INVALID_CREDENTIALS')) return errors;
  return {
    error: 'Mot de passe incorrect.',
    fields: { currentPassword: 'Mot de passe incorrect.' },
  };
}

/** The common frame of the profile's edit sheets: error, fields, Annuler / Enregistrer. */
function EditSheet({
  visible,
  onClose,
  title,
  errors,
  busy,
  submitLabel = 'Enregistrer',
  onSubmit,
  children,
  danger = false,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  errors: FormErrors;
  busy: boolean;
  submitLabel?: string;
  onSubmit: () => void;
  children: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title} locked={busy}>
      {errors.error !== undefined && <ErrorBanner>{errors.error}</ErrorBanner>}
      {children}
      <SheetActions>
        <Button variant="neutral" disabled={busy} onPress={onClose} style={{ flex: 1 }}>
          Annuler
        </Button>
        <Button
          variant={danger ? 'dangerSolid' : 'primary'}
          busy={busy}
          onPress={onSubmit}
          style={{ flex: 1 }}
        >
          {submitLabel}
        </Button>
      </SheetActions>
    </Sheet>
  );
}

/** Edits one name (first or last): each has its own pencil, as on the web. */
export function NameSheet({
  field,
  user,
  onClose,
}: {
  field: 'firstName' | 'lastName' | null;
  user: User;
  onClose: () => void;
}) {
  const { setUser } = useSession();
  const { errors, setErrors, busy, submit } = useSubmit();
  const [value, setValue] = useState('');
  const [shownFor, setShownFor] = useState<typeof field>(null);
  // Filled with the current name each time the sheet opens.
  if (field !== shownFor) {
    setShownFor(field);
    if (field !== null) setValue(user[field]);
  }
  const close = () => {
    setErrors({ fields: {} });
    onClose();
  };
  const label = field === 'lastName' ? 'Nom' : 'Prénom(s)';
  return (
    <EditSheet
      visible={field !== null}
      onClose={close}
      title={`Modifier ${field === 'lastName' ? 'mon nom' : 'mon prénom'}`}
      errors={errors}
      busy={busy}
      onSubmit={() =>
        void submit(async () => {
          if (field === null) return;
          const input = validate(updateMeBodySchema, { [field]: value });
          if (!input.ok) {
            setErrors({
              ...input.errors,
              fields: { [field]: input.errors.fields[field] ?? input.errors.error ?? '' },
            });
            return;
          }
          setUser(
            await api.request('/me', { method: 'PATCH', body: input.data, schema: userSchema }),
          );
          flash('Nom enregistré');
          onClose();
        })
      }
    >
      <TextField
        label={label}
        value={value}
        onChangeText={setValue}
        icon={UserIcon}
        autoFocus
        autoCapitalize="words"
        autoComplete={field === 'lastName' ? 'family-name' : 'given-name'}
        maxLength={60}
        error={field === null ? undefined : errors.fields[field]}
      />
    </EditSheet>
  );
}

function PasswordField({
  value,
  onChangeText,
  error,
}: {
  value: string;
  onChangeText: (value: string) => void;
  error: string | undefined;
}) {
  return (
    <TextField
      label="Mot de passe actuel"
      value={value}
      onChangeText={onChangeText}
      icon={LockIcon}
      secret
      autoComplete="current-password"
      textContentType="password"
      error={error}
      hint="Pour confirmer que c’est bien vous."
    />
  );
}

/** The phone number is the login: changing it asks for the password. */
export function PhoneSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { setUser } = useSession();
  const { errors, setErrors, busy, submit } = useSubmit();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const close = () => {
    setErrors({ fields: {} });
    setPassword('');
    onClose();
  };
  return (
    <EditSheet
      visible={visible}
      onClose={close}
      title="Changer de numéro"
      errors={errors}
      busy={busy}
      onSubmit={() =>
        void submit(async () => {
          const input = validate(changePhoneBodySchema, { phone, currentPassword: password });
          if (!input.ok) {
            setErrors(input.errors);
            return;
          }
          try {
            setUser(
              await api.request('/me/phone', {
                method: 'POST',
                body: input.data,
                schema: userSchema,
              }),
            );
          } catch (error) {
            if (error instanceof ApiProblem && error.code === 'INVALID_CREDENTIALS') {
              setErrors(wrongPassword({ error: error.message, fields: {} }));
              return;
            }
            throw error;
          }
          flash('Numéro mis à jour. Utilisez-le pour vous connecter.');
          setPhone('');
          close();
        })
      }
    >
      <TextField
        label="Nouveau numéro"
        value={phone}
        onChangeText={setPhone}
        icon={PhoneIcon}
        placeholder="01 97 00 00 00"
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        error={errors.fields.phone}
        hint="C’est avec ce numéro que vous vous connecterez."
      />
      <PasswordField
        value={password}
        onChangeText={setPassword}
        error={errors.fields.currentPassword}
      />
    </EditSheet>
  );
}

/** Adding or changing the address: a code is sent to it, then typed here. */
export function EmailSheet({
  visible,
  current,
  onClose,
}: {
  visible: boolean;
  current: string | null;
  onClose: () => void;
}) {
  const { setUser } = useSession();
  const { errors, setErrors, busy, submit } = useSubmit();
  const [step, setStep] = useState<'address' | 'code'>('address');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const close = () => {
    setErrors({ fields: {} });
    setStep('address');
    setPassword('');
    setCode('');
    onClose();
  };

  const sendCode = () =>
    submit(async () => {
      const input = validate(changeEmailBodySchema, { email, currentPassword: password });
      if (!input.ok) {
        setErrors(input.errors);
        return;
      }
      try {
        await api.request('/me/email', { method: 'POST', body: input.data });
      } catch (error) {
        if (error instanceof ApiProblem && error.code === 'INVALID_CREDENTIALS') {
          setErrors(wrongPassword({ error: error.message, fields: {} }));
          return;
        }
        throw error;
      }
      setCode('');
      setStep('code');
    });

  if (step === 'code') {
    return (
      <EditSheet
        visible={visible}
        onClose={close}
        title="Confirmer l’adresse"
        errors={errors}
        busy={busy}
        submitLabel="Confirmer"
        onSubmit={() =>
          void submit(async () => {
            const input = validate(confirmEmailBodySchema, { code });
            if (!input.ok) {
              setErrors(input.errors);
              return;
            }
            setUser(
              await api.request('/me/email/confirm', {
                method: 'POST',
                body: input.data,
                schema: userSchema,
              }),
            );
            flash('Adresse e-mail confirmée');
            setEmail('');
            close();
          })
        }
      >
        <Text size={15}>
          Un code vient d’être envoyé à{' '}
          <Text weight="semibold" size={15}>
            {email.trim()}
          </Text>
          .
        </Text>
        <PinInput
          label="Code reçu par e-mail"
          value={code}
          onChangeText={setCode}
          autoFocus
          error={errors.fields.code}
          hint="Il expire au bout de 15 minutes."
        />
        <View>
          <Button variant="link" disabled={busy} onPress={() => void sendCode()}>
            Renvoyer un code
          </Button>
          <Button
            variant="link"
            disabled={busy}
            onPress={() => {
              setErrors({ fields: {} });
              setStep('address');
            }}
          >
            Changer d’adresse
          </Button>
        </View>
      </EditSheet>
    );
  }

  return (
    <EditSheet
      visible={visible}
      onClose={close}
      title={current === null ? 'Ajouter une adresse e-mail' : 'Changer d’adresse e-mail'}
      errors={errors}
      busy={busy}
      submitLabel="Recevoir un code"
      onSubmit={() => void sendCode()}
    >
      <TextField
        label="Adresse e-mail"
        value={email}
        onChangeText={setEmail}
        icon={MailIcon}
        placeholder="nom@exemple.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        error={errors.fields.email}
        hint="Nous y enverrons un code pour la confirmer."
      />
      <PasswordField
        value={password}
        onChangeText={setPassword}
        error={errors.fields.currentPassword}
      />
    </EditSheet>
  );
}

/** Every session is closed by the API, this one included: sign in again after. */
export function PasswordSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { signOut } = useSession();
  const { errors, setErrors, busy, submit } = useSubmit();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const close = () => {
    setErrors({ fields: {} });
    setCurrent('');
    setPassword('');
    setConfirmation('');
    onClose();
  };
  return (
    <EditSheet
      visible={visible}
      onClose={close}
      title="Changer mon mot de passe"
      errors={errors}
      busy={busy}
      submitLabel="Changer"
      onSubmit={() =>
        void submit(async () => {
          const input = validate(changePasswordBodySchema, {
            currentPassword: current,
            newPassword: password,
          });
          if (!input.ok) {
            setErrors(input.errors);
            return;
          }
          if (confirmation !== password) {
            setErrors({
              error: 'Vérifiez les champs signalés.',
              fields: { confirmPassword: PASSWORDS_DIFFER },
            });
            return;
          }
          try {
            await api.request('/me/password', { method: 'POST', body: input.data });
          } catch (error) {
            if (error instanceof ApiProblem && error.code === 'INVALID_CREDENTIALS') {
              setErrors(wrongPassword({ error: error.message, fields: {} }));
              return;
            }
            throw error;
          }
          flash('Mot de passe changé. Reconnectez-vous avec le nouveau.');
          close();
          await signOut();
        })
      }
    >
      <PasswordField
        value={current}
        onChangeText={setCurrent}
        error={errors.fields.currentPassword}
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
      <Label>Vous serez déconnecté·e de tous vos appareils.</Label>
    </EditSheet>
  );
}

/** Deleting the account: personal data is erased, the password confirms it. */
export function DeleteAccountSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { signOut } = useSession();
  const { errors, setErrors, busy, submit } = useSubmit();
  const [password, setPassword] = useState('');
  const close = () => {
    setErrors({ fields: {} });
    setPassword('');
    onClose();
  };
  return (
    <EditSheet
      visible={visible}
      onClose={close}
      title="Supprimer mon compte ?"
      errors={errors}
      busy={busy}
      danger
      submitLabel="Supprimer"
      onSubmit={() =>
        void submit(async () => {
          const input = validate(deleteAccountBodySchema, { currentPassword: password });
          if (!input.ok) {
            setErrors(input.errors);
            return;
          }
          try {
            await api.request('/me', { method: 'DELETE', body: input.data });
          } catch (error) {
            if (error instanceof ApiProblem && error.code === 'INVALID_CREDENTIALS') {
              setErrors(wrongPassword({ error: error.message, fields: {} }));
              return;
            }
            throw error;
          }
          flash('Votre compte a été supprimé.');
          close();
          await signOut();
        })
      }
    >
      <Text size={15}>
        Vos informations personnelles sont effacées. Vous ne pourrez plus vous connecter.
      </Text>
      <PasswordField
        value={password}
        onChangeText={setPassword}
        error={errors.fields.currentPassword}
      />
    </EditSheet>
  );
}

/** Choosing, taking or removing the profile photo. */
export function PhotoSheet({
  visible,
  hasPhoto,
  onClose,
}: {
  visible: boolean;
  hasPhoto: boolean;
  onClose: () => void;
}) {
  const { setUser } = useSession();
  const { errors, setErrors, busy, submit } = useSubmit();
  const close = () => {
    setErrors({ fields: {} });
    onClose();
  };

  const pick = (camera: boolean) =>
    submit(async () => {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setErrors({
            error: 'Autorisez l’accès à l’appareil photo dans les réglages du téléphone.',
            fields: {},
          });
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      };
      const result = camera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      const asset = result.assets?.[0];
      if (result.canceled || !asset) return;
      const type = asset.mimeType ?? 'image/jpeg';
      const data = await (await fetch(asset.uri)).blob();
      if (
        !(AVATAR_MEDIA_TYPES as readonly string[]).includes(type) ||
        data.size > AVATAR_MAX_BYTES
      ) {
        setErrors({ error: errorMessageFr('INVALID_IMAGE'), fields: {} });
        return;
      }
      setUser(
        await api.request('/me/avatar', {
          method: 'PUT',
          raw: { data, contentType: type },
          schema: userSchema,
        }),
      );
      flash('Photo de profil enregistrée');
      onClose();
    });

  return (
    <Sheet visible={visible} onClose={close} title="Photo de profil" locked={busy}>
      {errors.error !== undefined && <ErrorBanner>{errors.error}</ErrorBanner>}
      <Label>Elle aide les membres de vos tontines à vous reconnaître.</Label>
      <Button icon={CameraIcon} busy={busy} onPress={() => void pick(true)}>
        Prendre une photo
      </Button>
      <Button variant="secondary" disabled={busy} onPress={() => void pick(false)}>
        Choisir dans la galerie
      </Button>
      {hasPhoto && (
        <Button
          variant="danger"
          icon={TrashIcon}
          disabled={busy}
          onPress={() =>
            void submit(async () => {
              setUser(await api.request('/me/avatar', { method: 'DELETE', schema: userSchema }));
              flash('Photo de profil retirée');
              onClose();
            })
          }
        >
          Retirer la photo
        </Button>
      )}
      <Button variant="neutral" disabled={busy} onPress={close}>
        Annuler
      </Button>
    </Sheet>
  );
}
