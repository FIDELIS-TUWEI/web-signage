"use client";

import { AUTH_LIMITS } from "@signage/shared";
import { ApiClientError } from "@signage/shared/api-client";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";

/** Shared by "accept invite" (asks for a name) and "reset password". */
export function SetPasswordForm({ mode, token }: { mode: "invite" | "reset"; token: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const password = String(fd.get("password") ?? "");
    if (password.length < AUTH_LIMITS.passwordMinLength) {
      setError(
        `Use at least ${AUTH_LIMITS.passwordMinLength} characters. A short sentence works well.`,
      );
      return;
    }
    if (password !== fd.get("confirm")) {
      setError("The two passwords don't match.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      if (mode === "invite") {
        await api.post("/api/public/invite", {
          token,
          name: String(fd.get("name") ?? ""),
          password,
        });
      } else {
        await api.post("/api/public/password-reset", { token, password });
      }
      window.location.assign(`/login?done=${mode}`);
    } catch (err) {
      setPending(false);
      setError(err instanceof ApiClientError ? err.message : "Something went wrong. Try again.");
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {error && (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {mode === "invite" && (
        <div className="space-y-1.5">
          <Label htmlFor="name">Your name</Label>
          <Input
            id="name"
            name="name"
            autoComplete="name"
            required
            minLength={2}
            maxLength={80}
            autoFocus
          />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="password">New password</Label>
        <Input id="password" name="password" type="password" autoComplete="new-password" required />
        <p className="text-xs text-muted-foreground">
          At least {AUTH_LIMITS.passwordMinLength} characters.
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirm">Confirm password</Label>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}
        {mode === "invite" ? "Create account" : "Set new password"}
      </Button>
    </form>
  );
}
