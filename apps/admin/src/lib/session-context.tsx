"use client";

import { can as canRole, type Permission, type PropertyDTO, type Role } from "@signage/shared";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo } from "react";
import { PROPERTY_COOKIE } from "./constants";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  totpEnabled: boolean;
}

interface SessionValue {
  user: SessionUser;
  properties: PropertyDTO[];
  property: PropertyDTO | null;
  setProperty(id: string): void;
  /** UI hint only — the API enforces every permission. */
  can(permission: Permission): boolean;
}

const Ctx = createContext<SessionValue | null>(null);

export function SessionProvider({
  user,
  properties,
  currentPropertyId,
  children,
}: {
  user: SessionUser;
  properties: PropertyDTO[];
  currentPropertyId: string | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const setProperty = useCallback(
    (id: string) => {
      document.cookie = `${PROPERTY_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`;
      router.refresh();
    },
    [router],
  );
  const value = useMemo<SessionValue>(
    () => ({
      user,
      properties,
      property: properties.find((p) => p.id === currentPropertyId) ?? properties[0] ?? null,
      setProperty,
      can: (p) => canRole(user.role, p),
    }),
    [user, properties, currentPropertyId, setProperty],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession must be used inside <SessionProvider>");
  return v;
}
