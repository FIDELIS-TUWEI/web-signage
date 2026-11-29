import { z } from "zod";
import { type Role, ROLES, USER_STATUSES, type UserStatus } from "../constants";
import { emailSchema } from "./auth";
import { objectId } from "./common";

export const roleSchema = z.enum(ROLES);

export const inviteUserSchema = z.object({
  email: emailSchema,
  name: z.string().trim().min(2).max(80),
  role: roleSchema,
  propertyIds: z.array(objectId).max(20).default([]),
});
export type InviteUserInput = z.infer<typeof inviteUserSchema>;

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    role: roleSchema,
    propertyIds: z.array(objectId).max(20),
    status: z.enum(["active", "disabled"]),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const userListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  role: roleSchema.optional(),
  status: z.enum(USER_STATUSES).optional(),
  propertyId: objectId.optional(),
});

/** Shape returned by the API — never contains secrets. */
export interface UserDTO {
  id: string;
  email: string;
  name: string;
  role: Role;
  propertyIds: string[];
  status: UserStatus;
  totpEnabled: boolean;
  lastLoginAt: string | null;
  lockedUntil: string | null;
  createdAt: string;
}

/** Returned once when an invite or reset link is generated (no email delivery yet). */
export interface OneTimeLinkDTO {
  url: string;
  expiresAt: string;
}
