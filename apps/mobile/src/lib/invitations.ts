const CODE = /^[A-Za-z0-9]{16,32}$/;
const IN_LINK = /rejoindre\/([A-Za-z0-9]{16,32})(?:[/?#]|$)/;

/**
 * The invitation code in what was pasted: the link shared on WhatsApp
 * (https://…/rejoindre/<code> or cauri://rejoindre/<code>), or the bare code.
 */
export function invitationCodeFrom(text: string): string | null {
  const trimmed = text.trim();
  if (CODE.test(trimmed)) return trimmed;
  return IN_LINK.exec(trimmed)?.[1] ?? null;
}

/** An invitation opened while signed out: shown again once signed in. */
let pending: string | null = null;

export function rememberInvitation(code: string) {
  pending = code;
}

export function takePendingInvitation(): string | null {
  const code = pending;
  pending = null;
  return code;
}
