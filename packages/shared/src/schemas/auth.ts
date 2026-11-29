import { z } from "zod";
import { AUTH_LIMITS } from "../constants";

export const emailSchema = z.email("Enter a valid email").trim().toLowerCase().max(254);

export const passwordSchema = z
  .string()
  .min(AUTH_LIMITS.passwordMinLength, `Use at least ${AUTH_LIMITS.passwordMinLength} characters`)
  .max(AUTH_LIMITS.passwordMaxLength);

export const totpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit code");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(AUTH_LIMITS.passwordMaxLength),
  totp: z
    .string()
    .trim()
    .max(10)
    .optional()
    .transform((v) => (v ? v : undefined)),
});
export type LoginInput = z.infer<typeof loginSchema>;

/** One-time tokens are 32 random bytes, base64url encoded (43 chars). */
export const oneTimeTokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{32,128}$/, "Invalid or expired link");

export const acceptInviteSchema = z.object({
  token: oneTimeTokenSchema,
  name: z.string().trim().min(2).max(80),
  password: passwordSchema,
});
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;

export const resetPasswordSchema = z.object({
  token: oneTimeTokenSchema,
  password: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(AUTH_LIMITS.passwordMaxLength),
    newPassword: passwordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: "New password must differ from the current one",
    path: ["newPassword"],
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const totpVerifySchema = z.object({ code: totpCodeSchema });
export const totpDisableSchema = z.object({
  password: z.string().min(1).max(AUTH_LIMITS.passwordMaxLength),
  code: totpCodeSchema,
});
