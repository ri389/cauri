import { describe, expect, it } from 'vitest';
import { InvalidEnvironmentError, parseEnv } from './env.js';

const validEnv = {
  DATABASE_URL: 'postgresql://cauri:cauri@localhost:5436/cauri',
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
    });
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
    expect(() => parseEnv({ DATABASE_URL: '' })).toThrow(InvalidEnvironmentError);
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });

  it('rejects a non-PostgreSQL database URL', () => {
    expect(() => parseEnv({ DATABASE_URL: 'mysql://localhost/cauri' })).toThrow(/postgresql:\/\//);
  });

  it('reports every invalid variable at once', () => {
    const run = () => parseEnv({ API_PORT: 'abc', NODE_ENV: 'staging' });
    expect(run).toThrow(/API_PORT/);
    expect(run).toThrow(/NODE_ENV/);
    expect(run).toThrow(/DATABASE_URL/);
  });
});
