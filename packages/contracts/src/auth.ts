import { z } from 'zod';
import { displayTextSchema, idSchema, phoneSchema, timestampSchema } from './common.js';

export const CLIENT_TYPES = ['WEB', 'MOBILE'] as const;
export type ClientType = (typeof CLIENT_TYPES)[number];

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/**
 * What a new password must contain, shared by the API (validation) and the
 * clients (live checklist under the field). Login accepts any password.
 */
export const PASSWORD_RULES = [
  {
    id: 'length',
    labelFr: `${PASSWORD_MIN_LENGTH} caractères minimum`,
    test: (value: string) => value.length >= PASSWORD_MIN_LENGTH,
  },
  { id: 'uppercase', labelFr: 'Une majuscule', test: (value: string) => /\p{Lu}/u.test(value) },
  { id: 'lowercase', labelFr: 'Une minuscule', test: (value: string) => /\p{Ll}/u.test(value) },
  { id: 'digit', labelFr: 'Un chiffre', test: (value: string) => /\d/.test(value) },
] as const;
export type PasswordRuleId = (typeof PASSWORD_RULES)[number]['id'];

/** The rules a password does not meet yet (empty when it is acceptable). */
export function unmetPasswordRules(value: string): PasswordRuleId[] {
  return PASSWORD_RULES.filter((rule) => !rule.test(value)).map((rule) => rule.id);
}

export const passwordSchema = z
  .string()
  .max(PASSWORD_MAX_LENGTH)
  .superRefine((value, context) => {
    for (const rule of unmetPasswordRules(value)) {
      context.addIssue({
        code: 'custom',
        message: `Password rule not met: ${rule}`,
        params: { rule },
      });
    }
  })
  .meta({
    description: `${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters, with an uppercase letter, a lowercase letter and a digit`,
  });

/** First name(s), as written by the person ("Rachidatou Ayélé"). */
export const firstNameSchema = displayTextSchema(1, 60).meta({
  description: 'First name(s)',
  example: 'Rachidatou Ayélé',
});

export const lastNameSchema = displayTextSchema(1, 60).meta({
  description: 'Last name',
  example: 'Sanni',
});

/** The name the other members see: first name(s) then last name. */
export function fullName(firstName: string, lastName: string): string {
  // Accounts migrated from a single-word name have an empty last name.
  return [firstName, lastName].filter((part) => part !== '').join(' ');
}

export const refreshBodySchema = z
  .object({ refreshToken: z.string().min(1).max(200) })
  .meta({ id: 'RefreshBody' });
export type RefreshBody = z.infer<typeof refreshBodySchema>;

export const logoutBodySchema = refreshBodySchema.meta({ id: 'LogoutBody' });

export const changePasswordBodySchema = z
  .object({
    currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
    newPassword: passwordSchema,
  })
  .meta({ id: 'ChangePasswordBody' });
export type ChangePasswordBody = z.infer<typeof changePasswordBodySchema>;

/** The phone number is the login: changing it requires the password. */
export const changePhoneBodySchema = z
  .object({
    phone: phoneSchema,
    currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  })
  .meta({ id: 'ChangePhoneBody' });
export type ChangePhoneBody = z.input<typeof changePhoneBodySchema>;

/** Length of the one-time codes sent by email (password reset, address confirmation). */
export const RESET_CODE_LENGTH = 6;

/** A one-time code as typed: spaces around are ignored. */
export const oneTimeCodeSchema = z
  .string()
  .trim()
  .regex(new RegExp(`^\\d{${RESET_CODE_LENGTH}}$`))
  .meta({ description: `The ${RESET_CODE_LENGTH}-digit code received by email` });

/** An email address, lowercased so the same address is never stored twice. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email())
  .meta({ description: 'Email address (stored lowercase)', example: 'awa@example.com' });

/**
 * Sign-up, step 1: checks that the number and the address are free, then sends
 * a code to the address. The first name greets the person in the email.
 */
export const signupCodeBodySchema = z
  .object({
    phone: phoneSchema,
    email: emailSchema,
    firstName: firstNameSchema,
  })
  .meta({ id: 'SignupCodeBody' });
export type SignupCodeBody = z.input<typeof signupCodeBodySchema>;

/** Sign-up, step 2: the account, with the code received at its address. */
export const registerBodySchema = z
  .object({
    phone: phoneSchema,
    email: emailSchema,
    code: oneTimeCodeSchema,
    password: passwordSchema,
    firstName: firstNameSchema,
    lastName: lastNameSchema,
    clientType: z.enum(CLIENT_TYPES).default('WEB'),
  })
  .meta({ id: 'RegisterBody' });
export type RegisterBody = z.input<typeof registerBodySchema>;

/**
 * What a person signs in with: their phone number or their confirmed email
 * address. Anything with an "@" is read as an address.
 */
export const loginIdentifierSchema = z
  .string()
  .trim()
  .min(1)
  .max(254)
  .transform((value, context) => {
    const parsed = value.includes('@')
      ? emailSchema.safeParse(value)
      : phoneSchema.safeParse(value);
    if (!parsed.success) {
      context.addIssue({ code: 'custom', message: 'Not a phone number or an email address' });
      return z.NEVER;
    }
    return value.includes('@')
      ? { kind: 'email' as const, value: parsed.data }
      : { kind: 'phone' as const, value: parsed.data };
  })
  .meta({
    description: 'Phone number or email address of the account',
    example: '01 97 00 00 01',
  });

export const loginBodySchema = z
  .object({
    identifier: loginIdentifierSchema,
    // Never reveal password rules at login: any non-empty string is checked.
    password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
    clientType: z.enum(CLIENT_TYPES).default('WEB'),
  })
  .meta({ id: 'LoginBody' });
export type LoginBody = z.input<typeof loginBodySchema>;

/**
 * Step 1 of a forgotten password: a one-time code goes by email to the
 * account's confirmed address. The person types that address (or their number).
 */
export const passwordResetRequestBodySchema = z
  .object({ identifier: loginIdentifierSchema })
  .meta({ id: 'PasswordResetRequestBody' });
export type PasswordResetRequestBody = z.input<typeof passwordResetRequestBodySchema>;

/** Step 2: the code received and the new password. Signs in on success. */
export const passwordResetBodySchema = z
  .object({
    identifier: loginIdentifierSchema,
    code: oneTimeCodeSchema,
    newPassword: passwordSchema,
    clientType: z.enum(CLIENT_TYPES).default('WEB'),
  })
  .meta({ id: 'PasswordResetBody' });
export type PasswordResetBody = z.input<typeof passwordResetBodySchema>;

/** Adding or changing the email address: a code is sent to it, the password is required. */
export const changeEmailBodySchema = z
  .object({
    email: emailSchema,
    currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  })
  .meta({ id: 'ChangeEmailBody' });
export type ChangeEmailBody = z.input<typeof changeEmailBodySchema>;

/** The code received at the new address: it is then saved on the account. */
export const confirmEmailBodySchema = z
  .object({ code: oneTimeCodeSchema })
  .meta({ id: 'ConfirmEmailBody' });
export type ConfirmEmailBody = z.input<typeof confirmEmailBodySchema>;

/** Deleting the account requires the password. */
export const deleteAccountBodySchema = z
  .object({ currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH) })
  .meta({ id: 'DeleteAccountBody' });
export type DeleteAccountBody = z.infer<typeof deleteAccountBodySchema>;

export const updateMeBodySchema = z
  .object({ firstName: firstNameSchema, lastName: lastNameSchema })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { error: 'At least one field must be provided' })
  .meta({ id: 'UpdateMeBody' });
export type UpdateMeBody = z.input<typeof updateMeBodySchema>;

export const userSchema = z
  .object({
    id: idSchema,
    phone: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    /** First name(s) then last name, as shown to the other members. */
    displayName: z.string(),
    phoneVerified: z.boolean(),
    /** Confirmed email address, where password reset codes go; null when none. */
    email: z.string().nullable(),
    /** Null without a profile photo; otherwise versions its URL. */
    avatarUpdatedAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
  })
  .meta({ id: 'User' });

/** Profile photos: what `PUT /me/avatar` accepts (the body is the image itself). */
export const AVATAR_MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
/** Side of the square WebP the API stores and serves. */
export const AVATAR_SIZE = 256;
export type User = z.infer<typeof userSchema>;

export const tokenPairSchema = z
  .object({
    accessToken: z.string(),
    accessTokenExpiresAt: timestampSchema,
    refreshToken: z.string(),
    refreshTokenExpiresAt: timestampSchema,
  })
  .meta({ id: 'TokenPair' });
export type TokenPair = z.infer<typeof tokenPairSchema>;

export const authResponseSchema = z
  .object({ user: userSchema, tokens: tokenPairSchema })
  .meta({ id: 'AuthResponse' });
export type AuthResponse = z.infer<typeof authResponseSchema>;
