import { createHash, createHmac } from 'node:crypto';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  canonicalizeParticipants,
  commitToSeed,
  computeDrawOrder,
  DRAW_ALGORITHM,
  hashParticipants,
  isValidSeed,
  verifyDraw,
  type DrawParticipant,
  type DrawRecord,
} from './draw.js';
import { DomainError } from './errors.js';

const SEED = 'a3f1c2e4b5d6978812345678909abcdef0123456789abcdef0123456789abcde'.slice(0, 64);

const participants: DrawParticipant[] = [
  { membershipId: 'm-03', displayName: 'Chantal' },
  { membershipId: 'm-01', displayName: 'Akossiwa' },
  { membershipId: 'm-04', displayName: 'Dossou' },
  { membershipId: 'm-02', displayName: 'Bio' },
];

const seedOf = (n: number) => createHash('sha256').update(`seed-${n}`).digest('hex');

const participantsArb = fc
  .uniqueArray(fc.uuid(), { minLength: 2, maxLength: 100 })
  .map((ids) => ids.map((membershipId) => ({ membershipId, displayName: membershipId })));
const seedArb = fc
  .uint8Array({ minLength: 32, maxLength: 32 })
  .map((bytes) => Buffer.from(bytes).toString('hex'));

function revealedRecord(): DrawRecord {
  return {
    algorithm: DRAW_ALGORITHM,
    participants,
    participantsHash: hashParticipants(participants),
    seedCommitment: commitToSeed(SEED),
    seed: SEED,
    resultOrder: computeDrawOrder(SEED, participants),
  };
}

describe('seed and commitment', () => {
  it('validates seeds as 64 lowercase hex characters', () => {
    expect(isValidSeed(SEED)).toBe(true);
    expect(isValidSeed(SEED.toUpperCase())).toBe(false);
    expect(isValidSeed(SEED.slice(1))).toBe(false);
    expect(() => commitToSeed('zz')).toThrow(DomainError);
  });

  it('commits with SHA-256 of the raw seed bytes (independently reproducible)', () => {
    expect(commitToSeed(SEED)).toBe(
      createHash('sha256').update(Buffer.from(SEED, 'hex')).digest('hex'),
    );
  });
});

describe('participants', () => {
  it('canonicalizes by membership id', () => {
    expect(canonicalizeParticipants(participants).map((p) => p.membershipId)).toEqual([
      'm-01',
      'm-02',
      'm-03',
      'm-04',
    ]);
  });

  it('rejects duplicates', () => {
    const duplicated = [...participants, { membershipId: 'm-02', displayName: 'Bio bis' }];
    expect(() => canonicalizeParticipants(duplicated)).toThrow(/twice/);
  });

  it('hashes ids only, independent of input order and display names', () => {
    const renamed = [...participants]
      .reverse()
      .map((p) => ({ ...p, displayName: p.displayName.toUpperCase() }));
    expect(hashParticipants(renamed)).toBe(hashParticipants(participants));
    expect(hashParticipants(participants)).toBe(
      createHash('sha256').update('["m-01","m-02","m-03","m-04"]').digest('hex'),
    );
  });
});

describe('computeDrawOrder', () => {
  it('is reproducible with a 10-line independent implementation (Node crypto)', () => {
    // Reference implementation of the documented algorithm, written separately.
    const reference = (seed: string, ids: string[]) => {
      const order = [...ids].sort();
      for (let i = order.length - 1; i > 0; i--) {
        const bound = i + 1;
        const limit = Math.floor(2 ** 32 / bound) * bound;
        let j = -1;
        for (let counter = 0; j < 0; counter++) {
          const value = createHmac('sha256', Buffer.from(seed, 'hex'))
            .update(`cauri-draw-v1:${i}:${counter}`)
            .digest()
            .readUInt32BE(0);
          if (value < limit) j = value % bound;
        }
        [order[i], order[j]] = [order[j] as string, order[i] as string];
      }
      return order;
    };
    for (let n = 0; n < 50; n++) {
      const ids = Array.from({ length: 2 + (n % 30) }, (_, k) => `member-${k}`);
      const people = ids.map((membershipId) => ({ membershipId, displayName: membershipId }));
      expect(computeDrawOrder(seedOf(n), people)).toEqual(reference(seedOf(n), ids));
    }
  });

  it('is pinned for a known seed: changing the algorithm would break past draws', () => {
    expect(computeDrawOrder(SEED, participants)).toMatchInlineSnapshot(`
      [
        "m-01",
        "m-03",
        "m-02",
        "m-04",
      ]
    `);
  });

  it('depends only on the seed and the set of participants (property)', () => {
    fc.assert(
      fc.property(seedArb, participantsArb, (seed, people) => {
        const order = computeDrawOrder(seed, people);
        expect(computeDrawOrder(seed, [...people].reverse())).toEqual(order);
      }),
      { numRuns: 50 },
    );
  });

  it('always returns a permutation of the participants (property)', () => {
    fc.assert(
      fc.property(seedArb, participantsArb, (seed, people) => {
        const order = computeDrawOrder(seed, people);
        expect([...order].sort()).toEqual(people.map((p) => p.membershipId).sort());
      }),
      { numRuns: 100 },
    );
  });

  it('makes every order equally likely (6 000 deterministic seeds, 3 members)', () => {
    const counts = new Map<string, number>();
    const three = participants.slice(0, 3);
    for (let n = 0; n < 6000; n++) {
      const key = computeDrawOrder(seedOf(n), three).join(',');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    // Expected 1000 each, standard deviation ≈ 29: allow ±5σ.
    for (const count of counts.values()) {
      expect(count).toBeGreaterThan(855);
      expect(count).toBeLessThan(1145);
    }
  });
});

describe('verifyDraw', () => {
  it('accepts an honest draw', () => {
    expect(verifyDraw(revealedRecord())).toEqual({
      valid: true,
      checks: {
        algorithmSupported: true,
        participantsHashMatches: true,
        seedMatchesCommitment: true,
        resultOrderMatches: true,
      },
    });
  });

  it('detects a seed that does not match the commitment', () => {
    const other = seedOf(1);
    const record = {
      ...revealedRecord(),
      seed: other,
      resultOrder: computeDrawOrder(other, participants),
    };
    const result = verifyDraw(record);
    expect(result.valid).toBe(false);
    expect(result.checks.seedMatchesCommitment).toBe(false);
    expect(result.checks.resultOrderMatches).toBe(true);
  });

  it('detects a participant list changed after the commitment', () => {
    const record = {
      ...revealedRecord(),
      participants: [...participants, { membershipId: 'm-05', displayName: 'Intrus' }],
    };
    const result = verifyDraw(record);
    expect(result.checks.participantsHashMatches).toBe(false);
    expect(result.checks.resultOrderMatches).toBe(false);
  });

  it('detects a tampered result order', () => {
    const record = revealedRecord();
    const tampered = { ...record, resultOrder: [...record.resultOrder].reverse() };
    expect(verifyDraw(tampered).checks.resultOrderMatches).toBe(false);
  });

  it('reports an unknown algorithm, a malformed seed and duplicated participants', () => {
    const record = revealedRecord();
    expect(verifyDraw({ ...record, algorithm: 'other' }).checks.algorithmSupported).toBe(false);
    const badSeed = verifyDraw({ ...record, seed: 'not-hex' });
    expect(badSeed.checks.seedMatchesCommitment).toBe(false);
    expect(badSeed.checks.resultOrderMatches).toBe(false);
    const first = participants[0] as DrawParticipant;
    const duplicated = verifyDraw({ ...record, participants: [...participants, first] });
    expect(duplicated.valid).toBe(false);
    expect(duplicated.checks.participantsHashMatches).toBe(false);
  });
});
