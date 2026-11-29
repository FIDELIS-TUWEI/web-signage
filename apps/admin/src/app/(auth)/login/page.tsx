import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/server/auth/current-user";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; reason?: string; done?: string }>;
}) {
  if (await getAuthContext()) redirect("/");
  const sp = await searchParams;
  // Only allow same-site relative redirects.
  const callbackUrl =
    sp.callbackUrl?.startsWith("/") && !sp.callbackUrl.startsWith("//") ? sp.callbackUrl : "/";
  const notice =
    sp.reason === "expired"
      ? "Your session ended. Please sign in again."
      : sp.done === "invite"
        ? "Your account is ready. Sign in with your new password."
        : sp.done === "reset"
          ? "Password updated. Sign in with your new password."
          : null;
  return <LoginForm callbackUrl={callbackUrl} notice={notice} />;
}
