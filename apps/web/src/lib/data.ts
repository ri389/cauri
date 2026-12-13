import 'server-only';
import {
  auditChainVerificationSchema,
  auditEventPageSchema,
  drawSchema,
  invitationPreviewSchema,
  invitationSchema,
  memberListSchema,
  myDashboardSchema,
  pendingDeclarationListSchema,
  roundDetailSchema,
  roundListSchema,
  tontineDashboardSchema,
  tontineListSchema,
  tontineSchema,
  userSchema,
} from '@cauri/contracts';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { api, ApiProblem } from './api';
import { avatarPath } from './paths';

/** 404 from the API (unknown, or not a member) → this site's 404 page. */
async function orNotFound<T>(load: Promise<T>): Promise<T> {
  try {
    return await load;
  } catch (error) {
    if (error instanceof ApiProblem && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
}

/** Same as {@link orNotFound}, but a missing resource is a normal state (null). */
async function orNull<T>(load: Promise<T>): Promise<T | null> {
  try {
    return await load;
  } catch (error) {
    if (error instanceof ApiProblem && error.status === 404) return null;
    throw error;
  }
}

// `cache` dedupes calls made by a layout and its page within one request.

export const getMe = cache(() => api('/me', { schema: userSchema }));

export const getMyTontines = cache(
  async () => (await api('/tontines', { schema: tontineListSchema })).items,
);

export const getMyDashboard = cache(() => api('/me/dashboard', { schema: myDashboardSchema }));

export const getTontine = cache((id: string) =>
  orNotFound(api(`/tontines/${id}`, { schema: tontineSchema })),
);

export const getTontineDashboard = cache((id: string) =>
  orNotFound(api(`/tontines/${id}/dashboard`, { schema: tontineDashboardSchema })),
);

export const getMembers = cache(
  async (id: string) =>
    (await orNotFound(api(`/tontines/${id}/members`, { schema: memberListSchema }))).items,
);

/** Profile photo URL of each member, by membership id (lists show memberships). */
export const getMemberAvatars = cache(async (id: string) => {
  const members = await getMembers(id);
  return new Map(
    members.map((m) => [m.membershipId, avatarPath(m.userId, m.avatarUpdatedAt)] as const),
  );
});

export const getRounds = cache(
  async (id: string) =>
    (await orNotFound(api(`/tontines/${id}/rounds`, { schema: roundListSchema }))).items,
);

export const getRound = cache((roundId: string) =>
  orNotFound(api(`/rounds/${roundId}`, { schema: roundDetailSchema })),
);

export const getPendingDeclarations = cache(
  async (id: string) =>
    (
      await orNotFound(
        api(`/tontines/${id}/pending-declarations`, { schema: pendingDeclarationListSchema }),
      )
    ).items,
);

export const getCurrentInvitation = cache((id: string) =>
  orNull(api(`/tontines/${id}/invitations/current`, { schema: invitationSchema })),
);

export const getDraw = cache((id: string) =>
  orNull(api(`/tontines/${id}/draw`, { schema: drawSchema })),
);

export const getAuditPage = (id: string, cursor?: string) =>
  orNotFound(
    api(
      `/tontines/${id}/audit/events?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      {
        schema: auditEventPageSchema,
      },
    ),
  );

export const verifyAudit = (id: string) =>
  orNotFound(api(`/tontines/${id}/audit/verification`, { schema: auditChainVerificationSchema }));

export const getInvitationPreview = (code: string) =>
  orNull(
    api(`/invitations/${encodeURIComponent(code)}`, {
      schema: invitationPreviewSchema,
      auth: false,
    }),
  );
