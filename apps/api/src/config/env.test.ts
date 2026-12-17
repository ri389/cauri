import { describe, expect, it } from 'vitest';
import { InvalidEnvironmentError, parseEnv } from './env.js';

const validEnv = {
  DATABASE_URL: 'postgresql://cauri:cauri@localhost:5436/cauri',
  JWT_ACCESS_SECRET: 'x'.repeat(32),
};

describe('parseEnv', () => {
  it('applies defaults when optional variables are absent', () => {
    expect(parseEnv(validEnv)).toEqual({
      NODE_ENV: 'development',
      API_HOST: '0.0.0.0',
      API_PORT: 4580,
      LOG_LEVEL: 'info',
      TRUST_PROXY: false,
      DATABASE_URL: validEnv.DATABASE_URL,
      JWT_ACCESS_SECRET: validEnv.JWT_ACCESS_SECRET,
      AUTH_RATE_LIMIT_PER_MINUTE: 10,
      MAIL_FROM_NAME: 'Cauri',
      PUBLIC_URL: 'http://localhost:3580',
    });
  });

  it('requires a sender address with a Brevo key', () => {
    expect(() => parseEnv({ ...validEnv, BREVO_API_KEY: 'xkeysib-test' })).toThrow(
      /MAIL_FROM_EMAIL/,
    );
    expect(
      parseEnv({ ...validEnv, BREVO_API_KEY: 'xkeysib-test', MAIL_FROM_EMAIL: 'noreply@cauri.bj' })
        .MAIL_FROM_EMAIL,
    ).toBe('noreply@cauri.bj');
    expect(() => parseEnv({ ...validEnv, MAIL_FROM_EMAIL: 'not-an-address' })).toThrow(
      /MAIL_FROM_EMAIL/,
    );
  });

  it('coerces the port to a number', () => {
    expect(parseEnv({ ...validEnv, API_PORT: '8080' }).API_PORT).toBe(8080);
  });

  it('parses TRUST_PROXY as a boolean', () => {
    expect(parseEnv({ ...validEnv, TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true);
    expect(() => parseEnv({ ...validEnv, TRUST_PROXY: 'yes' })).toThrow(/TRUST_PROXY/);
  });

  it('treats empty strings as missing values', () => {
    expect(parseEnv({ ...validEnv, LOG_LEVEL: '' }).LOG_LEVEL).toBe('info');
    expect(() => parseEnv({ ...validEnv, DATABASE_URL: '' })).toThrow(InvalidEnvironmentError);
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(() => parseEnv({ JWT_ACCESS_SECRET: validEnv.JWT_ACCESS_SECRET })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('requires a long enough JWT secret', () => {
    expect(() => parseEnv({ ...validEnv, JWT_ACCESS_SECRET: 'short' })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
  });

  it('rejects a non-PostgreSQL database URL', () => {
    expect(() => parseEnv({ ...validEnv, DATABASE_URL: 'mysql://localhost/cauri' })).toThrow(
      /postgresql:\/\//,
    );
  });

  it('reports every invalid variable at once', () => {
    const run = () => parseEnv({ API_PORT: 'abc', NODE_ENV: 'staging' });
    expect(run).toThrow(/API_PORT/);
    expect(run).toThrow(/NODE_ENV/);
    expect(run).toThrow(/DATABASE_URL/);
  });
});
