'use server';

import {
  authResponseSchema,
  changePasswordBodySchema,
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
