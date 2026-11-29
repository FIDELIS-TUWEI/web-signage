import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { can } from "@signage/shared";
import { UsersPage } from "@/components/users/users-page";
import { getAuthContext } from "@/server/auth/current-user";

export const metadata: Metadata = { title: "Users" };

export default async function Page() {
  const auth = await getAuthContext();
  if (!auth || !can(auth.user.role, "user:read")) notFound();
  return <UsersPage />;
}
