"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { changePasswordSchema, ROLE_LABELS } from "@signage/shared";
import { useMutation } from "@tanstack/react-query";
import { Loader2, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session-context";

type PwIn = z.input<typeof changePasswordSchema>;

function PasswordCard() {
  const form = useForm<PwIn>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: "", newPassword: "" },
  });
  const m = useMutation({
    mutationFn: (v: PwIn) => api.post("/api/me/password", v),
    onSuccess: () => {
      form.reset();
      toast.success("Password changed. Other devices were signed out.");
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Password</CardTitle>
        <CardDescription>Changing it signs you out everywhere else.</CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit((v) => m.mutate(v))} className="space-y-4" noValidate>
            <FormField
              control={form.control}
              name="currentPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Current password</FormLabel>
                  <FormControl>
                    <Input type="password" autoComplete="current-password" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="newPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>New password</FormLabel>
                  <FormControl>
                    <Input type="password" autoComplete="new-password" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" disabled={m.isPending}>
              {m.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Change password
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}

function TwoFactorCard() {
  const { user } = useSession();
  const router = useRouter();
  const [setup, setSetup] = useState<{ qrDataUrl: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");

  const start = useMutation({
    mutationFn: () => api.post<{ qrDataUrl: string; secret: string }>("/api/me/totp"),
    onSuccess: setSetup,
  });
  const confirm = useMutation({
    mutationFn: () => api.post("/api/me/totp/verify", { code }),
    onSuccess: () => {
      setSetup(null);
      setCode("");
      toast.success("Two-factor authentication is on");
      router.refresh();
    },
  });
  const disable = useMutation({
    mutationFn: () => api.request("/api/me/totp", { method: "DELETE", body: { password, code } }),
    onSuccess: () => {
      setCode("");
      setPassword("");
      toast.success("Two-factor authentication is off");
      router.refresh();
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          Two-factor authentication{" "}
          {user.totpEnabled && <ShieldCheck className="h-4 w-4 text-success" aria-label="On" />}
        </CardTitle>
        <CardDescription>
          Use an authenticator app (Microsoft or Google Authenticator) for a 6-digit code at
          sign-in.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {user.totpEnabled ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              disable.mutate();
            }}
          >
            <p className="text-sm">
              Two-factor is on. To turn it off, confirm your password and a current code.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="pw">Password</Label>
                <Input
                  id="pw"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="code-off">Code</Label>
                <Input
                  id="code-off"
                  inputMode="numeric"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </div>
            </div>
            <Button type="submit" variant="outline" disabled={disable.isPending}>
              Turn off
            </Button>
          </form>
        ) : setup ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              confirm.mutate();
            }}
          >
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              <li>Open your authenticator app and scan this code.</li>
              <li>Enter the 6-digit code it shows.</li>
            </ol>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={setup.qrDataUrl}
              alt="QR code for your authenticator app"
              width={180}
              height={180}
              className="rounded-md border bg-white p-2"
            />
            <p className="text-xs text-muted-foreground">
              Can&apos;t scan? Enter this key:{" "}
              <code className="break-all font-mono">{setup.secret}</code>
            </p>
            <div className="max-w-40 space-y-1">
              <Label htmlFor="code-on">Code</Label>
              <Input
                id="code-on"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={confirm.isPending || code.length !== 6}>
              Turn on
            </Button>
          </form>
        ) : (
          <Button onClick={() => start.mutate()} disabled={start.isPending}>
            Set up two-factor
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function SessionsCard() {
  const m = useMutation({
    mutationFn: () => api.del<{ signedOut: number }>("/api/me/sessions"),
    onSuccess: (r) =>
      toast.success(
        r.signedOut ? `Signed out ${r.signedOut} other session(s)` : "No other sessions",
      ),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Other devices</CardTitle>
        <CardDescription>
          Sessions end after 60 minutes of inactivity or 12 hours in total.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="outline" onClick={() => m.mutate()} disabled={m.isPending}>
          Sign out all other devices
        </Button>
      </CardContent>
    </Card>
  );
}

export function AccountPage() {
  const { user } = useSession();
  return (
    <>
      <PageHeader
        title="Account & security"
        description={`${user.name} · ${user.email} · ${ROLE_LABELS[user.role]}`}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <PasswordCard />
        <TwoFactorCard />
        <SessionsCard />
      </div>
    </>
  );
}
