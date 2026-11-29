import type { Role } from "@signage/shared";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Assigned properties. Ignored for super admins, who can access all. */
  propertyIds: string[];
  totpEnabled: boolean;
}

export interface AuthContext {
  user: AuthUser;
  /** Raw session id (from the encrypted cookie). */
  sessionId: string;
}
