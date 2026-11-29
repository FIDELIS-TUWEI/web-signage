import { can } from "@signage/shared";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AuditPage } from "@/components/audit/audit-page";
import { getAuthContext } from "@/server/auth/current-user";

export const metadata: Metadata = { title: "Audit log" };

export default async function Page() {
  const auth = await getAuthContext();
  if (!auth || !can(auth.user.role, "audit:read")) notFound();
  return <AuditPage />;
}
