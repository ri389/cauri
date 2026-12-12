import { hash, verify } from '@node-rs/argon2';

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(digest: string, password: string): Promise<boolean>;
}

/**
 * argon2id with the library defaults, which match the OWASP recommendation
 * (19 MiB of memory, 2 iterations, 1 degree of parallelism).
 */
export const argon2Hasher: PasswordHasher = {
  hash: (password) => hash(password),
  async verify(digest, password) {
    try {
      return await verify(digest, password);
    } catch {
      // Malformed digest: treat as a failed verification.
      return false;
    }
  },
};
