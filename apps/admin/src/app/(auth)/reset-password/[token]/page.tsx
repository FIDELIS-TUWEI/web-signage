import { oneTimeTokenSchema } from "@signage/shared";
import type { Metadata } from "next";
import { peekOneTimeLink } from "@/server/auth/one-time-links";
import { connectDb } from "@/server/db/connect";
import { SetPasswordForm } from "../../set-password-form";

export const metadata: Metadata = { title: "Reset password" };

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let valid = false;
  if (oneTimeTokenSchema.safeParse(token).success) {
    await connectDb();
    valid = Boolean(await peekOneTimeLink("reset", token));
  }

  if (!valid) {
    return (
      <div className="space-y-2">
        <h1 className="text-xl font-semibold">Link expired</h1>
        <p className="text-sm text-muted-foreground">
          This reset link is invalid or has expired. Ask your IT Manager for a new one.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Choose a new password</h1>
        <p className="text-sm text-muted-foreground">
          You&apos;ll be signed out of all other devices.
        </p>
      </div>
      <SetPasswordForm mode="reset" token={token} />
    </div>
  );
}
