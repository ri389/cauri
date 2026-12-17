import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  fullName,
  loginBodySchema,
  changeEmailBodySchema,
  confirmEmailBodySchema,
  passwordResetBodySchema,
  passwordSchema,
  registerBodySchema,
  unmetPasswordRules,
  updateMeBodySchema,
} from './auth.js';
import { tontineDashboardSchema } from './dashboard.js';
import * as contracts from './index.js';
import {
  calendarDateSchema,
  idempotencyKeySchema,
  optionalTextSchema,
  paginationQuerySchema,
} from './common.js';
import { declarePaymentBodySchema, rejectDeclarationBodySchema } from './payments.js';
import { createTontineBodySchema, updateTontineBodySchema } from './tontines.js';

const validTontine = {
  name: '  Tontine   du marché ',
  contributionAmount: 10_000,
  frequency: { unit: 'MONTH', interval: 1 },
  startDate: '2027-01-05',
  payoutOrderMode: 'RANDOM_DRAW',
};

describe('registerBodySchema', () => {
  it('normalizes phone, address and name, defaults the client type', () => {
    expect(
      registerBodySchema.parse({
        phone: '01 97 00 00 00',
        email: ' Akossiwa@Exemple.BJ ',
        code: ' 012345 ',
        password: 'Motdepasse1',
        firstName: '  Akossiwa   Ayélé ',
        lastName: ' Dossou',
      }),
    ).toEqual({
      phone: '+2290197000000',
      email: 'akossiwa@exemple.bj',
      code: '012345',
      password: 'Motdepasse1',
      firstName: 'Akossiwa Ayélé',
      lastName: 'Dossou',
      clientType: 'WEB',
    });
  });

  it('reports every invalid field', () => {
    const result = registerBodySchema.safeParse({
      phone: '12',
      password: 'court',
      firstName: ' ',
    });
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((issue) => issue.path.join('.'));
    expect(paths).toEqual(
      expect.arrayContaining(['phone', 'email', 'code', 'password', 'firstName', 'lastName']),
    );
  });

  it('requires 8 characters with an uppercase, a lowercase letter and a digit', () => {
    expect(unmetPasswordRules('')).toEqual(['length', 'uppercase', 'lowercase', 'digit']);
    expect(unmetPasswordRules('motdepasse')).toEqual(['uppercase', 'digit']);
    expect(unmetPasswordRules('MOTDEPASSE1')).toEqual(['lowercase']);
    expect(unmetPasswordRules('Éa1')).toEqual(['length']);
    expect(unmetPasswordRules('Motdepasse1')).toEqual([]);
    expect(passwordSchema.safeParse('Motdepasse1').success).toBe(true);
    const weak = passwordSchema.safeParse('motdepasse');
    expect(weak.error?.issues.map((issue) => issue.message)).toEqual([
      'Password rule not met: uppercase',
      'Password rule not met: digit',
    ]);
    expect(passwordSchema.safeParse(`Aa1${'x'.repeat(200)}`).success).toBe(false);
  });

  it('builds the full name, and updates one name at a time', () => {
    expect(fullName('Rachidatou Ayélé', 'Sanni')).toBe('Rachidatou Ayélé Sanni');
    expect(fullName('Bio', '')).toBe('Bio');
    expect(updateMeBodySchema.parse({ lastName: ' Sanni ' })).toEqual({ lastName: 'Sanni' });
    expect(updateMeBodySchema.safeParse({}).success).toBe(false);
  });

  it('accepts any non-empty password at login', () => {
    expect(loginBodySchema.safeParse({ identifier: '0197000000', password: 'x' }).success).toBe(
      true,
    );
    expect(loginBodySchema.safeParse({ identifier: '0197000000', password: '' }).success).toBe(
      false,
    );
  });

  it('signs in with a phone number or an email address', () => {
    const identifier = (value: string) =>
      loginBodySchema.parse({ identifier: value, password: 'x' }).identifier;
    expect(identifier(' 01 97 00 00 00 ')).toEqual({ kind: 'phone', value: '+2290197000000' });
    expect(identifier(' Awa@Exemple.BJ ')).toEqual({ kind: 'email', value: 'awa@exemple.bj' });
    for (const value of ['', '12', 'awa@', 'awa exemple.bj']) {
      expect(loginBodySchema.safeParse({ identifier: value, password: 'x' }).success).toBe(false);
    }
  });
});

describe('passwordResetBodySchema', () => {
  const valid = {
    identifier: ' Awa@Exemple.BJ ',
    code: ' 012345 ',
    newPassword: 'Nouveau-secret2',
  };

  it('reads the address (or the number), trims the code and defaults the client', () => {
    expect(passwordResetBodySchema.parse(valid)).toEqual({
      identifier: { kind: 'email', value: 'awa@exemple.bj' },
      code: '012345',
      newPassword: 'Nouveau-secret2',
      clientType: 'WEB',
    });
  });

  it.each(['12345', '1234567', '12a456', ''])('rejects the code %j', (code) => {
    expect(passwordResetBodySchema.safeParse({ ...valid, code }).success).toBe(false);
  });

  it('applies the password rules to the new password', () => {
    expect(passwordResetBodySchema.safeParse({ ...valid, newPassword: 'faible' }).success).toBe(
      false,
    );
  });
});

describe('email schemas', () => {
  it('trims and lowercases the address', () => {
    expect(
      changeEmailBodySchema.parse({ email: '  Awa.Sanni@Example.COM ', currentPassword: 'x' }),
    ).toEqual({ email: 'awa.sanni@example.com', currentPassword: 'x' });
  });

  it.each(['', 'awa', 'awa@', '@example.com', 'awa @example.com'])(
    'rejects the address %j',
    (email) => {
      expect(changeEmailBodySchema.safeParse({ email, currentPassword: 'x' }).success).toBe(false);
    },
  );

  it('requires the password', () => {
    expect(
      changeEmailBodySchema.safeParse({ email: 'awa@example.com', currentPassword: '' }).success,
    ).toBe(false);
  });

  it('accepts a 6-digit confirmation code only', () => {
    expect(confirmEmailBodySchema.parse({ code: ' 004211 ' })).toEqual({ code: '004211' });
    expect(confirmEmailBodySchema.safeParse({ code: '4211' }).success).toBe(false);
  });
});

describe('tontine schemas', () => {
  it('normalizes the name and defaults the grace period on creation', () => {
    expect(createTontineBodySchema.parse(validTontine)).toMatchObject({
      name: 'Tontine du marché',
      gracePeriodDays: 0,
    });
  });

  it.each([
    ['decimal amount', { contributionAmount: 1000.5 }],
    ['amount too small', { contributionAmount: 100 }],
    ['impossible date', { startDate: '2027-02-30' }],
    ['unknown frequency unit', { frequency: { unit: 'YEAR', interval: 1 } }],
    ['zero interval', { frequency: { unit: 'DAY', interval: 0 } }],
    ['interval too long', { frequency: { unit: 'MONTH', interval: 13 } }],
    ['grace period too long', { gracePeriodDays: 30 }],
  ])('rejects a %s', (_label, override) => {
    expect(createTontineBodySchema.safeParse({ ...validTontine, ...override }).success).toBe(false);
  });

  it('never injects defaults into a partial update', () => {
    // A missing field must stay missing, or a rename would reset the grace period.
    expect(updateTontineBodySchema.parse({ name: 'Nouveau nom' })).toEqual({ name: 'Nouveau nom' });
  });

  it('rejects an empty update', () => {
    expect(updateTontineBodySchema.safeParse({}).success).toBe(false);
  });
});

describe('payment schemas', () => {
  it('turns an empty reference into null', () => {
    expect(declarePaymentBodySchema.parse({ method: 'CASH', reference: '   ' })).toEqual({
      method: 'CASH',
      reference: null,
    });
    expect(declarePaymentBodySchema.parse({ method: 'MTN_MOMO' })).toEqual({
      method: 'MTN_MOMO',
      reference: null,
    });
    expect(declarePaymentBodySchema.parse({ method: 'MOOV_MONEY', reference: ' TX123 ' })).toEqual({
      method: 'MOOV_MONEY',
      reference: 'TX123',
    });
  });

  it('bounds the reference length', () => {
    expect(optionalTextSchema(5).safeParse('123456').success).toBe(false);
    expect(optionalTextSchema(5).parse(null)).toBeNull();
  });

  it('requires a meaningful rejection reason', () => {
    expect(rejectDeclarationBodySchema.parse({ reason: '  Montant   incorrect ' })).toEqual({
      reason: 'Montant incorrect',
    });
    expect(rejectDeclarationBodySchema.safeParse({ reason: '  ' }).success).toBe(false);
  });
});

describe('OpenAPI components', () => {
  it('generates distinct components for derived schemas', () => {
    const schema = z.toJSONSchema(tontineDashboardSchema, { io: 'output' }) as {
      $defs: Record<string, unknown>;
    };
    expect(Object.keys(schema.$defs)).toEqual(
      expect.arrayContaining(['TontineDashboard', 'Tontine', 'RoundDetail', 'Contribution']),
    );
  });

  it('can generate every exported schema', () => {
    for (const [name, value] of Object.entries(contracts)) {
      if (value instanceof z.ZodType && name.endsWith('Schema')) {
        expect(() => z.toJSONSchema(value, { io: 'input', unrepresentable: 'any' })).not.toThrow();
      }
    }
  });
});

describe('common schemas', () => {
  it('validates calendar dates', () => {
    expect(calendarDateSchema.parse('2028-02-29')).toBe('2028-02-29');
    expect(calendarDateSchema.safeParse('2027-02-29').success).toBe(false);
  });

  it('validates idempotency keys', () => {
    expect(idempotencyKeySchema.safeParse('0b9d6c1e-2f3a-4c5d-8e9f-0a1b2c3d4e5f').success).toBe(
      true,
    );
    expect(idempotencyKeySchema.safeParse('short').success).toBe(false);
    expect(idempotencyKeySchema.safeParse('has spaces in it, sixteen+').success).toBe(false);
  });

  it('coerces and bounds pagination', () => {
    expect(paginationQuerySchema.parse({ limit: '20' })).toEqual({ limit: 20 });
    expect(paginationQuerySchema.parse({})).toEqual({ limit: 50 });
    expect(paginationQuerySchema.safeParse({ limit: '500' }).success).toBe(false);
  });

  it('produces a JSON Schema usable by OpenAPI', () => {
    const schema = z.toJSONSchema(createTontineBodySchema, { io: 'input' }) as {
      $defs: Record<string, { properties: Record<string, unknown> }>;
    };
    // Schemas with a meta id become reusable OpenAPI components.
    expect(Object.keys(schema.$defs.CreateTontineBody?.properties ?? {})).toEqual(
      expect.arrayContaining(['name', 'contributionAmount', 'startDate', 'payoutOrderMode']),
    );
  });
});
