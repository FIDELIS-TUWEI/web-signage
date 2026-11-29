"use client";

import type { AppReleaseDTO, DownloadLinkDTO, UploadUrlDTO } from "@pulse/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Ban, Check, Copy, Download, Loader2, QrCode, ShieldAlert, Upload } from "lucide-react";
import QRCode from "qrcode";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { formatBytes } from "@/lib/media-upload";
import { useSession } from "@/lib/session-context";

const KEY = ["app-releases"];

function QrDialog({ release, onClose }: { release: AppReleaseDTO | null; onClose(): void }) {
  const q = useQuery({
    queryKey: ["release-link", release?.id],
    enabled: Boolean(release),
    staleTime: 20 * 60_000,
    queryFn: async () => {
      const link = await api.post<DownloadLinkDTO>(`/api/app/releases/${release!.id}/link`);
      return { ...link, qr: await QRCode.toDataURL(link.url, { margin: 1, width: 320 }) };
    },
  });
  return (
    <Dialog open={Boolean(release)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Install {release?.versionName} on a screen</DialogTitle>
          <DialogDescription>
            Scan with the screen&apos;s camera, or open the link in Chrome on the screen. The link
            works for 30 minutes — no sign-in needed.
          </DialogDescription>
        </DialogHeader>
        {q.isPending ? (
          <Skeleton className="mx-auto h-72 w-72" />
        ) : q.data ? (
          <div className="space-y-2 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={q.data.qr}
              alt="QR code with the download link"
              className="mx-auto rounded-md border bg-white p-2"
              width={288}
              height={288}
            />
            <Input
              readOnly
              value={q.data.url}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Download link"
              className="text-xs"
            />
            <p className="text-xs text-muted-foreground">
              Expires {format(new Date(q.data.expiresAt), "HH:mm")}
            </p>
          </div>
        ) : (
          <ErrorState error={q.error} />
        )}
      </DialogContent>
    </Dialog>
  );
}

async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Manual upload (CI normally does this on each player-v* tag). */
function UploadCard() {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [versionName, setVersionName] = useState("");
  const [versionCode, setVersionCode] = useState("");
  const [notes, setNotes] = useState("");
  const [mandatory, setMandatory] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Choose an APK file");
      setStage("Computing checksum…");
      const sha256 = await sha256Hex(file);
      setStage("Uploading…");
      const vc = Number(versionCode);
      const up = await api.post<UploadUrlDTO>("/api/app/releases/upload-url", {
        versionCode: vc,
        versionName,
      });
      const put = await fetch(up.uploadUrl, { method: "PUT", headers: up.headers, body: file });
      if (!put.ok)
        throw new Error(`Storage upload failed (${put.status}). Check the bucket's CORS settings.`);
      setStage("Registering…");
      return api.post<AppReleaseDTO>("/api/app/releases", {
        versionCode: vc,
        versionName,
        storageKey: up.storageKey,
        sha256,
        bytes: file.size,
        releaseNotes: notes,
        mandatory,
      });
    },
    onSuccess: (r) => {
      toast.success(`Release ${r.versionName} is available to screens`);
      setFile(null);
      setVersionName("");
      setVersionCode("");
      setNotes("");
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onSettled: () => setStage(null),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Upload a release</CardTitle>
        <CardDescription>
          Normally done automatically by CI when a <code>player-v*</code> tag is pushed. Use the
          signed sideload APK from EAS.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            upload.mutate();
          }}
        >
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="apk">APK file</Label>
            <Input
              id="apk"
              type="file"
              accept=".apk,application/vnd.android.package-archive"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="vname">Version name</Label>
            <Input
              id="vname"
              placeholder="1.2.0"
              value={versionName}
              onChange={(e) => setVersionName(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="vcode">Version code</Label>
            <Input
              id="vcode"
              inputMode="numeric"
              placeholder="12"
              value={versionCode}
              onChange={(e) => setVersionCode(e.target.value.replace(/\D/g, ""))}
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="notes">Release notes</Label>
            <Textarea
              id="notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={mandatory} onCheckedChange={setMandatory} /> Mandatory (screens install
            at the next safe moment, not just overnight)
          </label>
          <div className="flex items-center justify-end gap-3 sm:col-span-2">
            {stage && <span className="text-sm text-muted-foreground">{stage}</span>}
            <Button
              type="submit"
              disabled={upload.isPending || !file || !versionName || !versionCode}
            >
              {upload.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}{" "}
              Upload
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function ReleaseCard({ r, latest, onQr }: { r: AppReleaseDTO; latest: boolean; onQr(): void }) {
  const { can } = useSession();
  const qc = useQueryClient();
  const [copied, setCopied] = useState(false);
  const patch = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch(`/api/app/releases/${r.id}`, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: KEY }),
  });
  return (
    <Card className={r.withdrawn ? "opacity-60" : undefined}>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2 text-lg">
            {r.versionName}
            <span className="text-sm font-normal text-muted-foreground">({r.versionCode})</span>
            {latest && !r.withdrawn && <Badge variant="success">Latest</Badge>}
            {r.mandatory && <Badge variant="warning">Mandatory</Badge>}
            {r.withdrawn && <Badge variant="outline">Withdrawn</Badge>}
          </CardTitle>
          <CardDescription>
            {format(new Date(r.createdAt), "d MMM yyyy, HH:mm")} · {formatBytes(r.bytes)} · by{" "}
            {r.createdBy}
          </CardDescription>
        </div>
        {!r.withdrawn && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onQr}>
              <QrCode className="h-4 w-4" /> QR for screen
            </Button>
            <Button size="sm" asChild>
              <a href={`/api/app/releases/${r.id}/download`}>
                <Download className="h-4 w-4" /> Download
              </a>
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {r.releaseNotes && <p className="whitespace-pre-line text-sm">{r.releaseNotes}</p>}
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="shrink-0">SHA-256</span>
          <code className="truncate font-mono">{r.sha256}</code>
          <button
            type="button"
            aria-label="Copy checksum"
            className="shrink-0 rounded p-1 hover:bg-accent"
            onClick={() => {
              void navigator.clipboard.writeText(r.sha256);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </div>
        {can("release:manage") && (
          <div className="flex flex-wrap gap-2 border-t pt-3">
            <Button
              variant="ghost"
              size="sm"
              disabled={patch.isPending || r.withdrawn}
              onClick={() => patch.mutate({ mandatory: !r.mandatory })}
            >
              <ShieldAlert className="h-4 w-4" /> {r.mandatory ? "Not mandatory" : "Mark mandatory"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className={r.withdrawn ? "" : "text-destructive"}
              disabled={patch.isPending}
              onClick={() => patch.mutate({ withdrawn: !r.withdrawn })}
            >
              <Ban className="h-4 w-4" /> {r.withdrawn ? "Restore" : "Withdraw"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function DownloadPage() {
  const { can } = useSession();
  const [qr, setQr] = useState<AppReleaseDTO | null>(null);
  const list = useQuery({
    queryKey: KEY,
    queryFn: () => api.get<{ items: AppReleaseDTO[] }>("/api/app/releases").then((r) => r.items),
  });
  const latestId = list.data?.find((r) => !r.withdrawn)?.id;

  return (
    <>
      <PageHeader
        title="Player app"
        description="Install the Pulse Signage Player on screens (sideload). Screens that already run it update themselves."
      />
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-base">Install on a new screen</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>
              On the screen, open <strong>Chrome</strong> and scan the release&apos;s{" "}
              <strong>QR</strong> (or type the link).
            </li>
            <li>
              When asked, allow <strong>Chrome → Install unknown apps</strong>, then tap{" "}
              <strong>Install</strong>.
            </li>
            <li>
              Press <strong>Home</strong> and choose <strong>Pulse Signage Player → Always</strong>{" "}
              to make it the home app.
            </li>
            <li>
              Open the player and pair it in <strong>Screens → Pair screen</strong>.
            </li>
          </ol>
          <p className="mt-2 text-xs text-muted-foreground">
            Kiosk lock and the hidden maintenance menu are explained in the screen setup guide.
          </p>
        </CardContent>
      </Card>
      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : list.data.length === 0 ? (
        <EmptyState
          title="No releases yet"
          description="Push a player-v* tag to build and publish one, or upload a signed APK below."
        />
      ) : (
        <div className="space-y-4">
          {list.data.map((r) => (
            <ReleaseCard key={r.id} r={r} latest={r.id === latestId} onQr={() => setQr(r)} />
          ))}
        </div>
      )}
      {can("release:manage") && (
        <div className="mt-6">
          <UploadCard />
        </div>
      )}
      <QrDialog release={qr} onClose={() => setQr(null)} />
    </>
  );
}
