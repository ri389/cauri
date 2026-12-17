'use server';

import {
  AVATAR_MAX_BYTES,
  AVATAR_MEDIA_TYPES,
  authResponseSchema,
  errorMessageFr,
  changeEmailBodySchema,
  changePasswordBodySchema,
  changePhoneBodySchema,
  confirmEmailBodySchema,
  deleteAccountBodySchema,
  loginBodySchema,
  passwordResetBodySchema,
  passwordResetRequestBodySchema,
  registerBodySchema,
  type ApiErrorCode,
  updateMeBodySchema,
  userSchema,
} from '@cauri/contracts';
import type { Route } from 'next';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { attempt, formText, parseForm, type ActionState } from '@/lib/actions';
import { safeNextPath } from '@/lib/paths';
import { clearSession, flash, refreshTokenOf, saveSession } from '@/lib/session';

/**
 * When the person confirms with their password, "wrong phone or password"
 * makes no sense: point at the password field instead.
 */
function wrongCurrentPassword(state: ActionState): ActionState {
  if (state.error !== errorMessageFr('INVALID_CREDENTIALS')) return state;
  return {
    error: 'Mot de passe incorrect.',
    fields: { currentPassword: 'Mot de passe incorrect.' },
  };
}

/** API errors that are about one field: the message goes under that field too. */
const ERROR_FIELDS: Partial<Record<ApiErrorCode, string>> = {
  PHONE_ALREADY_REGISTERED: 'phone',
  EMAIL_ALREADY_USED: 'email',
  EMAIL_CODE_INVALID: 'code',
  RESET_CODE_INVALID: 'code',
};

function pointAtField(state: ActionState): ActionState {
  for (const [code, field] of Object.entries(ERROR_FIELDS)) {
    const message = errorMessageFr(code);
    if (state.error === message) {
      return { ...state, fields: { ...state.fields, [field]: message } };
    }
  }
  return state;
}

export async function login(_state: ActionState, form: FormData): Promise<ActionState> {
  const body = {
    identifier: formText(form, 'identifier').trim(),
    password: formText(form, 'password'),
    clientType: 'WEB',
  } as const;
  // Checked here for a clear message; the API reads the identifier as typed.
  const input = parseForm(loginBodySchema, body);
  if (!input.ok) return input.state;
  return attempt(async () => {
    const { tokens } = await api('/auth/login', {
      method: 'POST',
      body,
      schema: authResponseSchema,
      auth: false,
    });
    await saveSession(tokens);
    redirect(safeNextPath(formText(form, 'suivant')));
  });
}

/**
 * Sign-up in two steps from the same form: "Continuer" (step=code) checks the
 * details and emails a code; "Créer mon compte" (step=create) sends the code
 * with the details, still in the form, and opens the session.
 */
export async function register(_state: ActionState, form: FormData): Promise<ActionState> {
  const details = parseForm(registerBodySchema.omit({ code: true }), {
    phone: formText(form, 'phone'),
    email: formText(form, 'email'),
    password: formText(form, 'password'),
    firstName: formText(form, 'firstName'),
    lastName: formText(form, 'lastName'),
    clientType: 'WEB',
  });
  if (!details.ok) return details.state;
  if (formText(form, 'confirmPassword') !== details.data.password) {
    return {
      error: 'Vérifiez les champs signalés.',
      fields: { confirmPassword: 'Les deux mots de passe ne correspondent pas.' },
    };
  }
  const { phone, email, firstName } = details.data;
  if (formText(form, 'step') !== 'create') {
    return pointAtField(
      await attempt(async () => {
        await api('/auth/register/code', {
          method: 'POST',
          body: { phone, email, firstName },
          auth: false,
        });
        return { ok: true };
      }),
    );
  }
  const input = parseForm(registerBodySchema, { ...details.data, code: formText(form, 'code') });
  if (!input.ok) return input.state;
  return pointAtField(
    await attempt(async () => {
      const { tokens, user } = await api('/auth/register', {
        method: 'POST',
        body: input.data,
        schema: authResponseSchema,
        auth: false,
      });
      await saveSession(tokens);
      await flash(`Bienvenue, ${user.firstName} !`);
      redirect(safeNextPath(formText(form, 'suivant')));
    }),
  );
}

export async function logout(): Promise<void> {
  const refreshToken = await refreshTokenOf();
  if (refreshToken) {
    // Best effort: the session is closed locally whatever the API answers.
    await api('/auth/logout', { method: 'POST', body: { refreshToken }, auth: false }).catch(
      () => undefined,
    );
  }
  await clearSession();
  redirect('/connexion');
}

export async function updateProfile(_state: ActionState, form: FormData): Promise<ActionState> {
  // Each dialog edits one name: send only the field the form holds.
  const body: Record<string, string> = {};
  for (const key of ['firstName', 'lastName'] as const) {
    if (form.has(key)) body[key] = formText(form, key);
  }
  const input = parseForm(updateMeBodySchema, body);
  if (!input.ok) return input.state;
  return attempt(async () => {
    await api('/me', { method: 'PATCH', body: input.data, schema: userSchema });
    await flash('Nom enregistré');
    revalidatePath('/', 'layout');
    return { ok: true };
  });
}

export async function changePassword(_state: ActionState, form: FormData): Promise<ActionState> {
  const input = parseForm(changePasswordBodySchema, {
    currentPassword: formText(form, 'currentPassword'),
    newPassword: formText(form, 'newPassword'),
  });
  if (!input.ok) return input.state;
  if (formText(form, 'confirmPassword') !== input.data.newPassword) {
    return {
      error: 'Vérifiez les champs signalés.',
      fields: { confirmPassword: 'Les deux mots de passe ne correspondent pas.' },
    };
  }
  return wrongCurrentPassword(
    await attempt(async () => {
      await api('/me/password', { method: 'POST', body: input.data });
      // Every session was closed by the API, this one included: sign in again.
      await clearSession();
      await flash('Mot de passe changé. Reconnectez-vous avec le nouveau.');
      redirect('/connexion');
    }),
  );
}

const isAvatarType = (type: string): boolean =>
  (AVATAR_MEDIA_TYPES as readonly string[]).includes(type);

export async function uploadAvatar(_state: ActionState, form: FormData): Promise<ActionState> {
  const photo = form.get('photo');
  if (!(photo instanceof File) || photo.size === 0) return { error: 'Choisissez une photo.' };
  if (!isAvatarType(photo.type) || photo.size > AVATAR_MAX_BYTES) {
    return { error: errorMessageFr('INVALID_IMAGE') };
  }
  return attempt(async () => {
    await api('/me/avatar', {
      method: 'PUT',
      raw: { data: photo, contentType: photo.type },
      schema: userSchema,
    });
    await flash('Photo de profil enregistrée');
    revalidatePath('/', 'layout');
    return { ok: true };
  });
}

export async function removeAvatar(_state?: ActionState, _form?: FormData): Promise<ActionState> {
  return attempt(async () => {
    await api('/me/avatar', { method: 'DELETE', schema: userSchema });
    await flash('Photo de profil retirée');
    revalidatePath('/', 'layout');
    return { ok: true };
  });
}

export async function changePhone(_state: ActionState, form: FormData): Promise<ActionState> {
  const input = parseForm(changePhoneBodySchema, {
    phone: formText(form, 'phone'),
    currentPassword: formText(form, 'currentPassword'),
  });
  if (!input.ok) return input.state;
  return wrongCurrentPassword(
    await attempt(async () => {
      await api('/me/phone', { method: 'POST', body: input.data, schema: userSchema });
      await flash('Numéro mis à jour. Utilisez-le pour vous connecter.');
      revalidatePath('/', 'layout');
      return { ok: true };
    }),
  );
}

/** Adding or changing the email address, step 1: a code is sent to it. */
export async function requestEmailChange(
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const input = parseForm(changeEmailBodySchema, {
    email: formText(form, 'email'),
    currentPassword: formText(form, 'currentPassword'),
  });
  if (!input.ok) return input.state;
  return wrongCurrentPassword(
    await attempt(async () => {
      await api('/me/email', { method: 'POST', body: input.data });
      return { ok: true };
    }),
  );
}

/** Step 2: the code received at the new address. */
export async function confirmEmail(_state: ActionState, form: FormData): Promise<ActionState> {
  const input = parseForm(confirmEmailBodySchema, { code: formText(form, 'code') });
  if (!input.ok) return input.state;
  return attempt(async () => {
    await api('/me/email/confirm', { method: 'POST', body: input.data, schema: userSchema });
    await flash('Adresse e-mail confirmée');
    revalidatePath('/', 'layout');
    return { ok: true };
  });
}

/** Where a forgotten password goes once the code is sent: the step that asks for it. */
function resetCodePath(identifier: string): Route {
  return `/mot-de-passe-oublie?compte=${encodeURIComponent(identifier)}` as Route;
}

export async function requestPasswordReset(
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  // Sent as typed (address or number): the API tells which, and the code step keeps it.
  const identifier = formText(form, 'identifier').trim();
  const input = parseForm(passwordResetRequestBodySchema, { identifier });
  if (!input.ok) return input.state;
  return attempt(async () => {
    await api('/auth/password-reset/request', {
      method: 'POST',
      body: { identifier },
      auth: false,
    });
    if (form.has('resend')) {
      await flash('Si ce compte a une adresse e-mail, un nouveau code vient d’y être envoyé.');
      revalidatePath('/mot-de-passe-oublie');
      return { ok: true };
    }
    redirect(resetCodePath(identifier));
  });
}

export async function resetPassword(_state: ActionState, form: FormData): Promise<ActionState> {
  const body = {
    identifier: formText(form, 'identifier').trim(),
    code: formText(form, 'code').trim(),
    newPassword: formText(form, 'newPassword'),
    clientType: 'WEB',
  } as const;
  const input = parseForm(passwordResetBodySchema, body);
  if (!input.ok) return input.state;
  if (formText(form, 'confirmPassword') !== input.data.newPassword) {
    return {
      error: 'Vérifiez les champs signalés.',
      fields: { confirmPassword: 'Les deux mots de passe ne correspondent pas.' },
    };
  }
  return pointAtField(
    await attempt(async () => {
      const { tokens } = await api('/auth/password-reset/confirm', {
        method: 'POST',
        body,
        schema: authResponseSchema,
        auth: false,
      });
      await saveSession(tokens);
      await flash('Mot de passe changé. Vous êtes connecté.');
      redirect('/');
    }),
  );
}

export async function deleteAccount(_state: ActionState, form: FormData): Promise<ActionState> {
  const input = parseForm(deleteAccountBodySchema, {
    currentPassword: formText(form, 'currentPassword'),
  });
  if (!input.ok) return input.state;
  return wrongCurrentPassword(
    await attempt(async () => {
      await api('/me', { method: 'DELETE', body: input.data });
      await clearSession();
      await flash('Votre compte a été supprimé.');
      redirect('/connexion');
    }),
  );
}
