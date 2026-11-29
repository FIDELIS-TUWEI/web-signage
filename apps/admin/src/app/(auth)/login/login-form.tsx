"use client";

import { Loader2 } from "lucide-react";
import { signIn } from "next-auth/react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const MESSAGES: Record<string, string> = {
  invalid_credentials: "Email or password is incorrect.",
  invalid_totp: "That code didn't work. Enter the current code from your authenticator app.",
  locked: "Too many failed attempts. Your account is locked for 15 minutes.",
  rate_limited: "Too many attempts from this network. Wait a few minutes and try again.",
};

export function LoginForm({ callbackUrl, notice }: { callbackUrl: string; notice: string | null }) {
  const [needsTotp, setNeedsTotp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const totpRef = useRef<HTMLInputElement>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const res = await signIn("credentials", {
      email: String(fd.get("email") ?? ""),
      password: String(fd.get("password") ?? ""),
      totp: String(fd.get("totp") ?? ""),
      redirect: false,
    });
    if (res?.ok && !res.error) {
      window.location.assign(callbackUrl);
      return;
    }
    setPending(false);
    const code = res?.code ?? "invalid_credentials";
    if (code === "totp_required") {
      setNeedsTotp(true);
      setTimeout(() => totpRef.current?.focus(), 0);
      return;
    }
    setError(MESSAGES[code] ?? MESSAGES.invalid_credentials!);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div>
        <h1 className="text-xl font-semibold">Sign in</h1>
        <p className="text-sm text-muted-foreground">Use your hotel work email.</p>
      </div>
      {notice && (
        <p className="rounded-md bg-accent p-3 text-sm text-accent-foreground">{notice}</p>
      )}
      {error && (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className={needsTotp ? "hidden" : "space-y-4"}>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="username" required autoFocus />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
      </div>
      {needsTotp && (
        <div className="space-y-1.5">
          <Label htmlFor="totp">6-digit code from your authenticator app</Label>
          <Input
            ref={totpRef}
            id="totp"
            name="totp"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            required
          />
        </div>
      )}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}
        {needsTotp ? "Verify" : "Sign in"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Forgot your password? Ask your IT Manager for a reset link.
      </p>
    </form>
  );
}
