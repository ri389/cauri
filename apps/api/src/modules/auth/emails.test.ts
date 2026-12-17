import { describe, expect, it } from 'vitest';
import {
  emailChangedEmail,
  emailConfirmationEmail,
  passwordResetEmail,
  signupEmail,
} from './emails.js';

const appUrl = 'https://cauri.example/';

describe('passwordResetEmail', () => {
  const email = passwordResetEmail({
    firstName: 'Awa',
    code: '042917',
    email: 'awa@exemple.bj',
    validMinutes: 15,
    appUrl,
  });

  it('carries the code in the subject, the text and the HTML', () => {
    expect(email.subject).toContain('042917');
    expect(email.text).toContain('042917');
    expect(email.html).toContain('042917');
    expect(email.html).toContain('Bonjour Awa,');
    expect(email.html).toContain('Valable 15 minutes');
  });

  it('links to the code step of the reset page, for this address', () => {
    const link = 'https://cauri.example/mot-de-passe-oublie?compte=awa%40exemple.bj';
    expect(email.text).toContain(link);
    expect(email.html).toContain(`href="${link}"`);
  });
});

describe('emailConfirmationEmail', () => {
  it('escapes what the person typed', () => {
    const email = emailConfirmationEmail({
      firstName: '<b>Ama</b>',
      code: '123456',
      email: 'a"b@exemple.bj',
      validMinutes: 15,
      appUrl,
    });
    expect(email.html).not.toContain('<b>Ama</b>');
    expect(email.html).toContain('Bonjour &lt;b&gt;Ama&lt;/b&gt;,');
    expect(email.html).toContain('a&quot;b@exemple.bj');
  });

  it('greets without a name when there is none', () => {
    const email = emailConfirmationEmail({
      firstName: null,
      code: '123456',
      email: 'awa@exemple.bj',
      validMinutes: 15,
      appUrl,
    });
    expect(email.text.startsWith('Bonjour,')).toBe(true);
  });
});

describe('emailChangedEmail', () => {
  it('names the new address and links to the profile', () => {
    const email = emailChangedEmail({ firstName: 'Awa', newEmail: 'neuve@exemple.bj', appUrl });
    expect(email.text).toContain('neuve@exemple.bj');
    expect(email.html).toContain('neuve@exemple.bj');
    expect(email.html).toContain('href="https://cauri.example/profil"');
  });
});

describe('signupEmail', () => {
  it('welcomes the person with the code', () => {
    const email = signupEmail({ firstName: 'Awa', code: '314159', validMinutes: 15, appUrl });
    expect(email.subject).toContain('314159');
    expect(email.text).toContain('314159');
    expect(email.html).toContain('Bienvenue sur Cauri');
    expect(email.html).toContain('Bonjour Awa,');
  });
});
