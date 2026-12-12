import { describe, expect, it } from 'vitest';
import { argon2Hasher } from './passwords.js';

describe('argon2Hasher', () => {
  it('hashes with argon2id and verifies', async () => {
    const digest = await argon2Hasher.hash('motdepasse');
    expect(digest).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    await expect(argon2Hasher.verify(digest, 'motdepasse')).resolves.toBe(true);
    await expect(argon2Hasher.verify(digest, 'autre')).resolves.toBe(false);
  });

  it('treats a malformed digest as a failed verification', async () => {
    await expect(argon2Hasher.verify('not-a-hash', 'motdepasse')).resolves.toBe(false);
  });
});
