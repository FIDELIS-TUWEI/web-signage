"use client";

import type { OneTimeLinkDTO } from "@signage/shared";
import { format } from "date-fns";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

/** Shows a one-time invite/reset link once, with copy-to-clipboard. Email delivery isn't configured yet. */
export function LinkDialog({
  link,
  kind,
  who,
  onClose,
}: {
  link: OneTimeLinkDTO | null;
  kind: "invite" | "reset";
  who: string;
  onClose(): void;
}) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    if (!link) return;
    await navigator.clipboard.writeText(link.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <Dialog open={Boolean(link)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {kind === "invite" ? "Invite link ready" : "Password reset link ready"}
          </DialogTitle>
          <DialogDescription>
            Send this link to <strong>{who}</strong> through a trusted channel (e.g. Teams or
            WhatsApp). It works once and expires{" "}
            {link ? format(new Date(link.expiresAt), "d MMM yyyy, HH:mm") : ""}.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input
            readOnly
            value={link?.url ?? ""}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Link"
          />
          <Button type="button" variant="outline" onClick={copy} aria-label="Copy link">
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          You won&apos;t be able to see this link again.
        </p>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
