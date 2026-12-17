import { loginBodySchema } from '@cauri/contracts';
import { describe, expect, it } from 'vitest';
import { ApiProblem, ApiUnavailable } from './api-client';
import { formErrors, validate } from './forms';

describe('validate', () => {
  it('returns the parsed data, or a French message per invalid field', () => {
    expect(validate(loginBodySchema, { identifier: '0197000001', password: 'x' })).toMatchObject({
      ok: true,
    });
    const result = validate(loginBodySchema, { identifier: 'awa@', password: '' });
    expect(result).toEqual({
      ok: false,
      errors: {
        error: 'Vérifiez les champs signalés.',
        fields: {
          identifier: expect.stringContaining('adresse e-mail') as string,
          password: expect.stringContaining('mot de passe') as string,
        },
      },
    });
  });
});

describe('formErrors', () => {
  it('points field errors of the API at their field', () => {
    expect(formErrors(new ApiProblem(409, 'EMAIL_ALREADY_USED'))).toEqual({
      error: 'Cette adresse e-mail est déjà utilisée par un autre compte.',
      fields: { email: 'Cette adresse e-mail est déjà utilisée par un autre compte.' },
    });
    expect(formErrors(new ApiProblem(422, 'RESET_CODE_INVALID')).fields.code).toMatch(
      /Ce code est incorrect/,
    );
  });

  it('explains a network failure', () => {
    expect(formErrors(new ApiUnavailable('down'))).toEqual({
      error: 'Connexion impossible. Vérifiez votre réseau, puis réessayez.',
      fields: {},
    });
  });
});
