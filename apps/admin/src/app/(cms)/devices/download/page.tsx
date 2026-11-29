import { can } from "@pulse/shared";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DownloadPage } from "@/components/releases/download-page";
import { getAuthContext } from "@/server/auth/current-user";

export const metadata: Metadata = { title: "Player app" };

export default async function Page() {
  const auth = await getAuthContext();
  if (!auth || !can(auth.user.role, "release:read")) notFound();
  return <DownloadPage />;
}
