"use client";

import { type ScreenDTO, type ScreenOrientation, type ZoneDTO } from "@pulse/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Eye, Loader2, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session-context";
import { ScreenCommands, ScreenHealth } from "./screen-ops";

const ORIENTATION_LABEL: Record<ScreenOrientation, string> = {
  landscape: "Landscape",
  portrait: "Portrait",
  auto: "Auto (device)",
};

function useZones(pid: string | undefined) {
  return useQuery({
    queryKey: ["zones", pid],
    queryFn: () =>
      api.get<{ items: ZoneDTO[] }>(`/api/properties/${pid}/zones`).then((r) => r.items),
    enabled: Boolean(pid),
  });
}

function StatusCell({ s }: { s: ScreenDTO }) {
  if (s.online) {
    return (
      <span className="flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full bg-success" aria-hidden /> Online
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2 text-muted-foreground">
      <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/50" aria-hidden />
      {s.lastSeenAt
        ? `Offline · ${formatDistanceToNow(new Date(s.lastSeenAt), { addSuffix: true })}`
        : "Never connected"}
    </span>
  );
}

function PairDialog({
  open,
  onOpenChange,
  initialCode,
}: {
  open: boolean;
  onOpenChange(o: boolean): void;
  initialCode: string;
}) {
  const { property } = useSession();
  const pid = property?.id;
  const qc = useQueryClient();
  const zones = useZones(pid);
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [orientation, setOrientation] = useState<ScreenOrientation>("landscape");
  const pair = useMutation({
    mutationFn: () =>
      api.post<ScreenDTO>(`/api/properties/${pid}/screens/pair`, {
        code,
        name,
        zoneId,
        orientation,
      }),
    onSuccess: (s) => {
      toast.success(`${s.name} paired — it will start playing in a few seconds`);
      void qc.invalidateQueries({ queryKey: ["screens", pid] });
      onOpenChange(false);
      setName("");
      setCode("");
    },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Pair a screen</DialogTitle>
          <DialogDescription>
            Install and open the Pulse Signage Player on the screen. It shows a 6-digit code.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            pair.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="pair-code">Code on the screen</Label>
            <Input
              id="pair-code"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              className="h-14 text-center text-3xl font-semibold tracking-[0.5em]"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              autoFocus={!initialCode}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pair-name">Screen name</Label>
            <Input
              id="pair-name"
              placeholder="e.g. Lobby — left of reception"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus={Boolean(initialCode)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Zone</Label>
              <Select value={zoneId} onValueChange={setZoneId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose zone" />
                </SelectTrigger>
                <SelectContent>
                  {zones.data?.map((z) => (
                    <SelectItem key={z.id} value={z.id}>
                      {z.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Orientation</Label>
              <Select
                value={orientation}
                onValueChange={(v) => setOrientation(v as ScreenOrientation)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ORIENTATION_LABEL) as ScreenOrientation[]).map((o) => (
                    <SelectItem key={o} value={o}>
                      {ORIENTATION_LABEL[o]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="submit"
              disabled={pair.isPending || code.length !== 6 || name.trim().length < 2 || !zoneId}
            >
              {pair.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Pair screen
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ScreenDialog({ screen, onClose }: { screen: ScreenDTO | null; onClose(): void }) {
  const { property, can } = useSession();
  const pid = property?.id;
  const qc = useQueryClient();
  const zones = useZones(pid);
  const [draft, setDraft] = useState<Partial<ScreenDTO>>({});
  const [confirm, setConfirm] = useState(false);
  const editable = can("screen:manage");
  const v = { ...screen, ...draft } as ScreenDTO;
  const save = useMutation({
    mutationFn: () =>
      api.patch<ScreenDTO>(`/api/properties/${pid}/screens/${screen!.id}`, {
        name: v.name,
        zoneId: v.zoneId,
        orientation: v.orientation,
        settings: v.settings,
      }),
    onSuccess: () => {
      toast.success("Saved — the screen updates on its next sync");
      void qc.invalidateQueries({ queryKey: ["screens", pid] });
      onClose();
    },
  });
  const unpair = useMutation({
    mutationFn: () => api.del(`/api/properties/${pid}/screens/${screen!.id}`),
    onSuccess: () => {
      toast.success("Unpaired");
      void qc.invalidateQueries({ queryKey: ["screens", pid] });
      setConfirm(false);
      onClose();
    },
  });
  if (!screen) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{screen.name}</DialogTitle>
          <DialogDescription>
            <StatusCell s={screen} />
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="sc-name">Name</Label>
            <Input
              id="sc-name"
              disabled={!editable}
              value={v.name}
              onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Zone</Label>
              <Select
                disabled={!editable}
                value={v.zoneId}
                onValueChange={(zoneId) => setDraft((d) => ({ ...d, zoneId }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {zones.data?.map((z) => (
                    <SelectItem key={z.id} value={z.id}>
                      {z.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Orientation</Label>
              <Select
                disabled={!editable}
                value={v.orientation}
                onValueChange={(o) =>
                  setDraft((d) => ({ ...d, orientation: o as ScreenOrientation }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ORIENTATION_LABEL) as ScreenOrientation[]).map((o) => (
                    <SelectItem key={o} value={o}>
                      {ORIENTATION_LABEL[o]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-sm">
            <label className="flex items-center gap-2">
              <Switch
                disabled={!editable}
                checked={v.settings.volume > 0}
                onCheckedChange={(c) =>
                  setDraft((d) => ({ ...d, settings: { ...v.settings, volume: c ? 60 : 0 } }))
                }
              />
              Video sound
            </label>
            <label
              className="flex items-center gap-2"
              title="Locks the screen to the player. Needs the device provisioned as device owner — see the screen setup guide."
            >
              <Switch
                disabled={!editable}
                checked={v.settings.kioskEnabled}
                onCheckedChange={(c) =>
                  setDraft((d) => ({ ...d, settings: { ...v.settings, kioskEnabled: c } }))
                }
              />
              Kiosk lock
            </label>
            <label
              className="flex items-center gap-2"
              title="Temperature next to the clock on events, forex and other board slides. Needs a weather location in Settings."
            >
              <Switch
                disabled={!editable}
                checked={v.settings.showWeather}
                onCheckedChange={(c) =>
                  setDraft((d) => ({ ...d, settings: { ...v.settings, showWeather: c } }))
                }
              />
              Weather in top bar
            </label>
          </div>
          <ScreenHealth screen={screen} />
          <ScreenCommands screen={screen} />
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <div className="flex gap-2">
            <Button variant="outline" asChild>
              <Link href={`/preview?screen=${screen.id}`}>
                <Eye className="h-4 w-4" /> Preview
              </Link>
            </Button>
            {editable && (
              <Button variant="ghost" className="text-destructive" onClick={() => setConfirm(true)}>
                Unpair
              </Button>
            )}
          </div>
          {editable && (
            <Button
              onClick={() => save.mutate()}
              disabled={save.isPending || Object.keys(draft).length === 0}
            >
              Save
            </Button>
          )}
        </DialogFooter>
        <ConfirmDialog
          open={confirm}
          onOpenChange={setConfirm}
          title={`Unpair ${screen.name}?`}
          description="Its access is revoked immediately and it goes back to showing a pairing code."
          confirmLabel="Unpair"
          isLoading={unpair.isPending}
          onConfirm={() => unpair.mutate()}
        />
      </DialogContent>
    </Dialog>
  );
}

export function ScreensPage() {
  const { property, can } = useSession();
  const pid = property?.id;
  const params = useSearchParams();
  const router = useRouter();
  // Scanning the QR on a screen opens /screens?pair=123456. Capture the code once:
  // the URL is cleaned up right after, which must not wipe the dialog.
  const [pairCode] = useState(() =>
    /^\d{6}$/.test(params.get("pair") ?? "") ? params.get("pair")! : "",
  );
  const [pairOpen, setPairOpen] = useState(() => Boolean(pairCode) && can("screen:manage"));
  const [selected, setSelected] = useState<ScreenDTO | null>(null);
  const screens = useQuery({
    queryKey: ["screens", pid],
    queryFn: () =>
      api.get<{ items: ScreenDTO[] }>(`/api/properties/${pid}/screens`).then((r) => r.items),
    enabled: Boolean(pid),
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (params.get("pair")) router.replace("/screens");
  }, [params, router]);

  if (!property) return <EmptyState title="No property selected" />;
  const online = screens.data?.filter((s) => s.online).length ?? 0;

  return (
    <>
      <PageHeader
        title="Screens"
        description={
          screens.data
            ? `${online} of ${screens.data.length} online`
            : "Paired signage screens at this property."
        }
        actions={
          can("screen:manage") && (
            <Button onClick={() => setPairOpen(true)}>
              <Plus className="h-4 w-4" /> Pair screen
            </Button>
          )
        }
      />
      {screens.isError ? (
        <ErrorState error={screens.error} onRetry={() => void screens.refetch()} />
      ) : screens.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : screens.data.length === 0 ? (
        <EmptyState
          title="No screens yet"
          description="Install the Pulse Signage Player on a screen, open it, then pair it with the code it shows."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Zone</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Content</TableHead>
                <TableHead className="hidden lg:table-cell">Device</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {screens.data.map((s) => (
                <TableRow key={s.id} className="cursor-pointer" onClick={() => setSelected(s)}>
                  <TableCell className="font-medium">{s.name}</TableCell>
                  <TableCell>{s.zoneName ?? "—"}</TableCell>
                  <TableCell>
                    <StatusCell s={s} />
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {s.contentVersion >= s.propertyContentVersion ? (
                      <Badge variant="success">Up to date</Badge>
                    ) : (
                      <Badge variant="warning">Syncing</Badge>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                    {[
                      s.telemetry.model,
                      s.telemetry.androidVersion && `Android ${s.telemetry.androidVersion}`,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <PairDialog
        key={pairCode || "pair"}
        open={pairOpen}
        onOpenChange={setPairOpen}
        initialCode={pairCode}
      />
      <ScreenDialog key={selected?.id} screen={selected} onClose={() => setSelected(null)} />
    </>
  );
}
