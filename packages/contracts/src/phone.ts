import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

export const DEFAULT_PHONE_COUNTRY: CountryCode = 'BJ';

/**
 * Normalizes a phone number to E.164 (`+2290197000000`).
 *
 * - National numbers default to Benin; international numbers (diaspora)
 *   are accepted with their `+` prefix.
 * - Benin switched to 10-digit mobile numbers in 2024 by prefixing `01`:
 *   an old 8-digit number is upgraded automatically.
 *
 * Returns `null` when the number is not valid.
 */
export function normalizePhone(
  input: string,
  defaultCountry: CountryCode = DEFAULT_PHONE_COUNTRY,
): string | null {
  const trimmed = input.trim();
  if (trimmed === '') return null;
  const parsed = parsePhoneNumberFromString(trimmed, defaultCountry);
  if (parsed?.isValid()) return parsed.number;

  const digits = trimmed.replace(/[\s.\-()]/g, '');
  const oldBenin = /^(?:(?:\+|00)229)?(\d{8})$/.exec(digits);
  const explicitlyBenin = digits.length > 8;
  if (oldBenin && (explicitlyBenin || defaultCountry === 'BJ')) {
    const upgraded = parsePhoneNumberFromString(`+22901${oldBenin[1] ?? ''}`);
    if (upgraded?.isValid()) return upgraded.number;
  }
  return null;
}

/** Display format, e.g. `+229 01 97 00 00 00`. */
export function formatPhone(e164: string): string {
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}
