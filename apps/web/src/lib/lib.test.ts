import { describe, expect, it } from 'vitest';
import { avatarPath, isPublicPath, loginPath, safeNextPath } from './paths';
import { accessTokenExpiry, needsRefresh } from './tokens';

function token(payload: object): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256' })}.${encode(payload)}.signature`;
}

describe('tokens', () => {
  const now = new Date('2026-12-12T09:00:00Z');

  it('reads the expiry without verifying', () => {
    expect(accessTokenExpiry(token({ exp: 1_800_000_000 }))?.toISOString()).toBe(
      '2027-01-15T08:00:00.000Z',
    );
    expect(accessTokenExpiry('not-a-token')).toBeNull();
    expect(accessTokenExpiry('a.%%%.c')).toBeNull();
    expect(accessTokenExpiry(token({ sub: 'x' }))).toBeNull();
    expect(accessTokenExpiry(token({ exp: 'soon' }))).toBeNull();
  });

  it('asks for a refresh shortly before expiry', () => {
    const inSeconds = (s: number) => token({ exp: now.getTime() / 1000 + s });
    expect(needsRefresh(undefined, now)).toBe(true);
    expect(needsRefresh(inSeconds(10), now)).toBe(true);
    expect(needsRefresh(inSeconds(600), now)).toBe(false);
    expect(needsRefresh('garbage', now)).toBe(true);
  });
});

describe('paths', () => {
  it('knows the public pages', () => {
    expect(isPublicPath('/connexion')).toBe(true);
    expect(isPublicPath('/rejoindre/abc')).toBe(true);
    expect(isPublicPath('/a-propos')).toBe(true);
    expect(isPublicPath('/mot-de-passe-oublie')).toBe(true);
    expect(isPublicPath('/rejoindre-pas')).toBe(false);
    expect(isPublicPath('/')).toBe(false);
  });

  it('only redirects to local paths', () => {
    expect(safeNextPath('/tontines/1')).toBe('/tontines/1');
    expect(safeNextPath('https://evil.example')).toBe('/');
    expect(safeNextPath('//evil.example')).toBe('/');
    expect(safeNextPath('/\\evil.example')).toBe('/');
    expect(safeNextPath('/connexion?x')).toBe('/');
    expect(safeNextPath(undefined)).toBe('/');
    expect(safeNextPath('')).toBe('/');
  });

  it('builds login links', () => {
    expect(loginPath()).toBe('/connexion');
    expect(loginPath('/')).toBe('/connexion');
    expect(loginPath('/rejoindre/abc')).toBe('/connexion?suivant=%2Frejoindre%2Fabc');
  });

  it('versions profile photo URLs', () => {
    expect(avatarPath('u1', null)).toBeNull();
    const first = avatarPath('u1', '2026-12-13T09:00:00.000Z');
    expect(first).toMatch(/^\/avatars\/u1\?v=[0-9a-z]+$/);
    expect(avatarPath('u1', '2026-12-13T09:00:01.000Z')).not.toBe(first);
  });
});
