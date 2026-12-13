'use server';

import {
  createTontineBodySchema,
  invitationSchema,
  memberListSchema,
  tontineSchema,
} from '@cauri/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { attempt, formText, parseForm, type ActionState } from '@/lib/actions';
import { flash } from '@/lib/session';

/** After a change: refresh every page (balances appear in several places), confirm, maybe move on. */
async function done(message: string, to?: string): Promise<ActionState> {
  await flash(message);
  revalidatePath('/', 'layout');
  if (to) redirect(to);
  return {};
}

const digitsOnly = (value: string) => value.replace(/\D/g, '');

export async function createTontine(_state: ActionState, form: FormData): Promise<ActionState> {
  const amount = digitsOnly(formText(form, 'contributionAmount'));
  // Quotidienne / Hebdomadaire / Mensuelle, or "every N days, weeks or months".
  const choice = formText(form, 'frequencyChoice');
  const frequency =
    choice === 'CUSTOM'
      ? {
          unit: formText(form, 'frequencyUnit'),
          interval: Number(formText(form, 'frequencyInterval') || Number.NaN),
        }
      : { unit: choice, interval: 1 };
  const input = parseForm(createTontineBodySchema, {
    name: formText(form, 'name'),
    contributionAmount: amount === '' ? Number.NaN : Number(amount),
    frequency,
    startDate: formText(form, 'startDate'),
    payoutOrderMode: formText(form, 'payoutOrderMode'),
    gracePeriodDays: Number(formText(form, 'gracePeriodDays') || '0'),
  });
  if (!input.ok) return input.state;
  return attempt(async () => {
    const tontine = await api('/tontines', {
      method: 'POST',
      body: input.data,
      schema: tontineSchema,
    });
    // Open the invitation link right away: inviting is the next step.
    await api(`/tontines/${tontine.id}/invitations`, { method: 'POST', schema: invitationSchema });
    return done('Tontine créée. Invitez maintenant les membres.', `/tontines/${tontine.id}`);
  });
}

export async function createInvitation(
  tontineId: string,
  _state?: ActionState,
  _form?: FormData,
): Promise<ActionState> {
  return attempt(async () => {
    await api(`/tontines/${tontineId}/invitations`, { method: 'POST', schema: invitationSchema });
    return done('Nouveau lien créé. L’ancien ne fonctionne plus.');
  });
}

export async function revokeInvitation(
  tontineId: string,
  _state?: ActionState,
  _form?: FormData,
): Promise<ActionState> {
  return attempt(async () => {
    await api(`/tontines/${tontineId}/invitations/current`, { method: 'DELETE' });
    return done('Lien d’invitation désactivé');
  });
}

export async function acceptInvitation(
  code: string,
  _state?: ActionState,
  _form?: FormData,
): Promise<ActionState> {
  return attempt(async () => {
    const tontine = await api(`/invitations/${encodeURIComponent(code)}/accept`, {
      method: 'POST',
      schema: tontineSchema,
    });
    return done(`Vous avez rejoint « ${tontine.name} »`, `/tontines/${tontine.id}`);
  });
}

export async function lockMembers(
  tontineId: string,
  _state?: ActionState,
  _form?: FormData,
): Promise<ActionState> {
  return attempt(async () => {
    await api(`/tontines/${tontineId}/lock-members`, { method: 'POST', schema: tontineSchema });
    return done('Liste des membres validée');
  });
}

export async function unlockMembers(
  tontineId: string,
  _state?: ActionState,
  _form?: FormData,
): Promise<ActionState> {
  return attempt(async () => {
    await api(`/tontines/${tontineId}/unlock-members`, { method: 'POST', schema: tontineSchema });
    return done('Liste rouverte : de nouveaux membres peuvent rejoindre');
  });
}

export async function setPayoutOrder(
  tontineId: string,
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const membershipIds = form.getAll('membershipId').filter((v) => typeof v === 'string');
  return attempt(async () => {
    await api(`/tontines/${tontineId}/payout-order`, {
      method: 'PUT',
      body: { membershipIds },
      schema: memberListSchema,
    });
    return done('Ordre de passage enregistré');
  });
}

export async function startTontine(
  tontineId: string,
  _state?: ActionState,
  _form?: FormData,
): Promise<ActionState> {
  return attempt(async () => {
    await api(`/tontines/${tontineId}/start`, { method: 'POST', schema: tontineSchema });
    return done('La tontine a démarré. Bonne épargne !');
  });
}

export async function cancelTontine(
  tontineId: string,
  _state?: ActionState,
  _form?: FormData,
): Promise<ActionState> {
  return attempt(async () => {
    await api(`/tontines/${tontineId}/cancel`, { method: 'POST', schema: tontineSchema });
    return done('Tontine annulée');
  });
}

export async function removeMember(
  tontineId: string,
  membershipId: string,
  _state?: ActionState,
  _form?: FormData,
): Promise<ActionState> {
  return attempt(async () => {
    await api(`/tontines/${tontineId}/members/${membershipId}`, { method: 'DELETE' });
    return done('Membre retiré');
  });
}

export async function leaveTontine(
  tontineId: string,
  _state?: ActionState,
  _form?: FormData,
): Promise<ActionState> {
  return attempt(async () => {
    await api(`/tontines/${tontineId}/leave`, { method: 'POST' });
    return done('Vous avez quitté la tontine', '/');
  });
}
