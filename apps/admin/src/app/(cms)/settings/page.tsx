import { can } from "@signage/shared";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SettingsPage } from "@/components/settings/settings-page";
import { getAuthContext } from "@/server/auth/current-user";

export const metadata: Metadata = { title: "Settings" };

export default async function Page() {
  const auth = await getAuthContext();
  if (!auth || !can(auth.user.role, "zone:manage")) notFound();
  return <SettingsPage />;
}
