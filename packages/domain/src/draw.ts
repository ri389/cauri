import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { canonicalJson, sha256Hex } from './canonical-json.js';
import { DomainError } from './errors.js';

/**
 * Verifiable random draw of the payout order (commit–reveal).
 *
 * 1. When the organizer locks the member list, the server draws a random
 *    32-byte seed and publishes `commitment = SHA-256(seed)` together with the
 *    hash of the canonical participant list.
 * 2. When the tontine starts, the seed is revealed and the order is derived
 *    deterministically from it with {@link computeDrawOrder}.
 * 3. Anyone can recompute every step with {@link verifyDraw}.
 *
 * The derivation is a Fisher–Yates shuffle whose random indexes come from
 * HMAC-SHA256(seed, "cauri-draw-v1:<step>:<counter>"), with rejection
 * sampling so that every permutation is exactly equally likely.
 */
export const DRAW_ALGORITHM = 'cauri-draw-v1';
export const DRAW_SEED_BYTES = 32;

const SEED_PATTERN = /^[0-9a-f]{64}$/;
const UINT32_RANGE = 2 ** 32;

export interface DrawParticipant {
  membershipId: string;
  displayName: string;
}

export function isValidSeed(seed: string): boolean {
  return SEED_PATTERN.test(seed);
}

function seedToBytes(seed: string): Uint8Array {
  if (!isValidSeed(seed)) {
    throw new DomainError('INVALID_DRAW_SEED', 'Draw seed must be 64 lowercase hex characters');
  }
  return hexToBytes(seed);
}

/** Participants sorted by membership id: the order the shuffle starts from. */
export function canonicalizeParticipants(
  participants: readonly DrawParticipant[],
): DrawParticipant[] {
  const sorted = [...participants].sort((a, b) =>
    a.membershipId < b.membershipId ? -1 : a.membershipId > b.membershipId ? 1 : 0,
  );
  for (let index = 1; index < sorted.length; index++) {
    if (sorted[index]?.membershipId === sorted[index - 1]?.membershipId) {
      throw new DomainError('DUPLICATE_PARTICIPANT', 'A participant appears twice in the draw', {
        membershipId: sorted[index]?.membershipId,
      });
    }
  }
  return sorted;
}

/** Hash of the canonical list of membership ids (display names may change later). */
export function hashParticipants(participants: readonly DrawParticipant[]): string {
  const ids = canonicalizeParticipants(participants).map((p) => p.membershipId);
  return sha256Hex(canonicalJson(ids));
}

export function commitToSeed(seed: string): string {
  return bytesToHex(sha256(seedToBytes(seed)));
}

/** Uniform integer in [0, bound) derived from the seed, without modulo bias. */
function uniformIndex(key: Uint8Array, step: number, bound: number): number {
  const limit = Math.floor(UINT32_RANGE / bound) * bound;
  for (let counter = 0; ; counter++) {
    const digest = hmac(sha256, key, utf8ToBytes(`${DRAW_ALGORITHM}:${step}:${counter}`));
    const value = new DataView(digest.buffer, digest.byteOffset, digest.byteLength).getUint32(0);
    if (value < limit) return value % bound;
  }
}

/** Payout order (first element = beneficiary of round 1). */
export function computeDrawOrder(seed: string, participants: readonly DrawParticipant[]): string[] {
  const key = seedToBytes(seed);
  const order = canonicalizeParticipants(participants).map((p) => p.membershipId);
  for (let i = order.length - 1; i > 0; i--) {
    const j = uniformIndex(key, i, i + 1);
    const current = order[i] as string;
    order[i] = order[j] as string;
    order[j] = current;
  }
  return order;
}

export interface DrawRecord {
  algorithm: string;
  participants: readonly DrawParticipant[];
  participantsHash: string;
  seedCommitment: string;
  seed: string;
  resultOrder: readonly string[];
}

export interface DrawVerification {
  valid: boolean;
  checks: {
    algorithmSupported: boolean;
    participantsHashMatches: boolean;
    seedMatchesCommitment: boolean;
    resultOrderMatches: boolean;
  };
}

/** Recomputes every step of a revealed draw. Never throws: reports what failed. */
export function verifyDraw(record: DrawRecord): DrawVerification {
  const algorithmSupported = record.algorithm === DRAW_ALGORITHM;
  const seedValid = isValidSeed(record.seed);

  let participantsHashMatches = false;
  let expectedOrder: string[] | null = null;
  try {
    participantsHashMatches = hashParticipants(record.participants) === record.participantsHash;
    if (seedValid) expectedOrder = computeDrawOrder(record.seed, record.participants);
  } catch {
    // Malformed participant list (e.g. duplicates): every dependent check fails.
  }

  const seedMatchesCommitment = seedValid && commitToSeed(record.seed) === record.seedCommitment;
  const resultOrderMatches =
    expectedOrder !== null &&
    expectedOrder.length === record.resultOrder.length &&
    expectedOrder.every((id, index) => id === record.resultOrder[index]);

  const checks = {
    algorithmSupported,
    participantsHashMatches,
    seedMatchesCommitment,
    resultOrderMatches,
  };
  return { valid: Object.values(checks).every(Boolean), checks };
}
