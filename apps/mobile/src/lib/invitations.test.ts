import { describe, expect, it } from 'vitest';
import { invitationCodeFrom, rememberInvitation, takePendingInvitation } from './invitations';

const code = 'Ab12Cd34Ef56Gh78';

describe('invitationCodeFrom', () => {
  it('reads the bare code', () => {
    expect(invitationCodeFrom(`  ${code} `)).toBe(code);
  });

  it('reads the code in a web or app link', () => {
    expect(invitationCodeFrom(`https://cauri.bj/rejoindre/${code}`)).toBe(code);
    expect(invitationCodeFrom(`cauri://rejoindre/${code}`)).toBe(code);
    expect(invitationCodeFrom(`Rejoins ma tontine :\nhttps://cauri.bj/rejoindre/${code}?x=1`)).toBe(
      code,
    );
  });

  it('refuses anything else', () => {
    expect(invitationCodeFrom('bonjour')).toBeNull();
    expect(invitationCodeFrom('https://cauri.bj/rejoindre/court')).toBeNull();
  });
});

describe('pending invitation', () => {
  it('is given back once', () => {
    rememberInvitation(code);
    expect(takePendingInvitation()).toBe(code);
    expect(takePendingInvitation()).toBeNull();
  });
});
