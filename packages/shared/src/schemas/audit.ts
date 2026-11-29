import { z } from "zod";
import { objectId } from "./common";

export const auditQuerySchema = z.object({
  propertyId: objectId.optional(),
  actorId: objectId.optional(),
  action: z
    .string()
    .trim()
    .regex(/^[a-z_.]+$/)
    .max(60)
    .optional(),
  entityType: z
    .string()
    .trim()
    .regex(/^[a-z_]+$/)
    .max(40)
    .optional(),
  entityId: objectId.optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;

export type AuditActorType = "user" | "device" | "system";

export interface AuditLogDTO {
  id: string;
  at: string;
  actor: { type: AuditActorType; id: string | null; label: string };
  propertyIds: string[];
  action: string;
  entity: { type: string; id: string | null; label: string | null };
  changes: Record<string, { before: unknown; after: unknown }> | null;
  meta: Record<string, unknown> | null;
}
