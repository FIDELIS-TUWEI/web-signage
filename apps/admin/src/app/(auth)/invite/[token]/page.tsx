import { oneTimeTokenSchema } from "@signage/shared";
import type { Metadata } from "next";
import { peekOneTimeLink } from "@/server/auth/one-time-links";
import { connectDb } from "@/server/db/connect";
import { User } from "@/server/db/models";
import { SetPasswordForm } from "../../set-password-form";

export const metadata: Metadata = { title: "Join" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let email: string | null = null;
  if (oneTimeTokenSchema.safeParse(token).success) {
    await connectDb();
    const link = await peekOneTimeLink("invite", token);
    const user = link ? await User.findById(link.userId).lean() : null;
    if (user?.status === "invited") email = user.email;
  }

  if (!email) {
    return (
      <div className="space-y-2">
        <h1 className="text-xl font-semibold">Link expired</h1>
        <p className="text-sm text-muted-foreground">
          This invite link is invalid or has expired. Ask your IT Manager to send you a new one.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Set up your account</h1>
        <p className="text-sm text-muted-foreground">
          You&apos;ll sign in as <span className="font-medium text-foreground">{email}</span>.
        </p>
      </div>
      <SetPasswordForm mode="invite" token={token} />
    </div>
  );
}
