'use server';

import {
  AVATAR_MAX_BYTES,
  AVATAR_MEDIA_TYPES,
  authResponseSchema,
  errorMessageFr,
  changePasswordBodySchema,
  changePhoneBodySchema,
  loginBodySchema,
  registerBodySchema,
  updateMeBodySchema,
  userSchema,
} from '@cauri/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { attempt, formText, parseForm, type ActionState } from '@/lib/actions';
import { joinName } from '@/lib/format';
import { safeNextPath } from '@/lib/paths';
import { clearSession, flash, refreshTokenOf, saveSession } from '@/lib/session';

export async function login(_state: ActionState, form: FormData): Promise<ActionState> {
  const input = parseForm(loginBodySchema, {
    phone: formText(form, 'phone'),
    password: formText(form, 'password'),
    clientType: 'WEB',
  });
  if (!input.ok) return input.state;
  return attempt(async () => {
    const { tokens } = await api('/auth/login', {
      method: 'POST',
      body: input.data,
      schema: authResponseSchema,
      auth: false,
    });
    await saveSession(tokens);
    redirect(safeNextPath(formText(form, 'suivant')));
  });
}

export async function register(_state: ActionState, form: FormData): Promise<ActionState> {
  const input = parseForm(registerBodySchema, {
    phone: formText(form, 'phone'),
    password: formText(form, 'password'),
    displayName: formText(form, 'displayName'),
    clientType: 'WEB',
  });
  if (!input.ok) return input.state;
  if (formText(form, 'confirmPassword') !== input.data.password) {
    return {
      error: 'Vérifiez les champs signalés.',
      fields: { confirmPassword: 'Les deux mots de passe ne correspondent pas.' },
    };
  }
  return attempt(async () => {
    const { tokens, user } = await api('/auth/register', {
      method: 'POST',
      body: input.data,
      schema: authResponseSchema,
      auth: false,
    });
    await saveSession(tokens);
    await flash(`Bienvenue, ${user.displayName} !`);
    redirect(safeNextPath(formText(form, 'suivant')));
  });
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
  const firstName = formText(form, 'firstName').trim();
  const lastName = formText(form, 'lastName').trim();
  // The last name may be empty: some accounts were created with a single name.
  if (firstName === '') {
    return {
      error: 'Vérifiez les champs signalés.',
      fields: { firstName: 'Entrez votre prénom.' },
    };
  }

  const input = parseForm(updateMeBodySchema, { displayName: joinName(firstName, lastName) });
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
  return attempt(async () => {
    await api('/me/password', { method: 'POST', body: input.data });
    // Every session was closed by the API, this one included: sign in again.
    await clearSession();
    await flash('Mot de passe changé. Reconnectez-vous avec le nouveau.');
    redirect('/connexion');
  });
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
  return attempt(async () => {
    await api('/me/phone', { method: 'POST', body: input.data, schema: userSchema });
    await flash('Numéro mis à jour. Utilisez-le pour vous connecter.');
    revalidatePath('/', 'layout');
    return { ok: true };
  });
}
