import { z } from 'zod';
import { displayTextSchema, idSchema, phoneSchema, timestampSchema } from './common.js';

export const CLIENT_TYPES = ['WEB', 'MOBILE'] as const;
export type ClientType = (typeof CLIENT_TYPES)[number];

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH)
  .max(PASSWORD_MAX_LENGTH)
  .meta({ description: `${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters` });

export const displayNameSchema = displayTextSchema(2, 60).meta({
  description: 'Name shown to the other members',
  example: 'Akossiwa Dossou',
});

export const registerBodySchema = z
  .object({
    phone: phoneSchema,
    password: passwordSchema,
    displayName: displayNameSchema,
    clientType: z.enum(CLIENT_TYPES).default('WEB'),
  })
  .meta({ id: 'RegisterBody' });
export type RegisterBody = z.input<typeof registerBodySchema>;

export const loginBodySchema = z
  .object({
    phone: phoneSchema,
    // Never reveal password rules at login: any non-empty string is checked.
    password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
    clientType: z.enum(CLIENT_TYPES).default('WEB'),
  })
  .meta({ id: 'LoginBody' });
export type LoginBody = z.input<typeof loginBodySchema>;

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

export const updateMeBodySchema = z
  .object({ displayName: displayNameSchema })
  .meta({ id: 'UpdateMeBody' });
export type UpdateMeBody = z.infer<typeof updateMeBodySchema>;

export const userSchema = z
  .object({
    id: idSchema,
    phone: z.string(),
    displayName: z.string(),
    phoneVerified: z.boolean(),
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
