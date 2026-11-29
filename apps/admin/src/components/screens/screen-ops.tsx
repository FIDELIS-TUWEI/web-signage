"use client";

import type { HeartbeatPointDTO, ScreenCommand, ScreenCommandDTO, ScreenDTO } from "@pulse/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Download, Eraser, Info, RefreshCw, RotateCw, ScanEye } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session-context";

const COMMANDS: { type: ScreenCommand; label: string; icon: typeof RefreshCw; hint: string }[] = [
  { type: "refresh_content", label: "Refresh", icon: RefreshCw, hint: "Re-sync content now" },
  { type: "identify", label: "Identify", icon: ScanEye, hint: "Flash the screen's name for 20s" },
  { type: "report_diagnostics", label: "Diagnostics", icon: Info, hint: "Report health now" },
  {
    type: "clear_cache",
    label: "Clear cache",
    icon: Eraser,
    hint: "Delete downloaded media and re-download",
  },
  { type: "reload_app", label: "Reload app", icon: RotateCw, hint: "Restart the player app" },
  {
    type: "check_app_update",
    label: "Check update",
    icon: Download,
    hint: "Look for a newer app version",
  },
];

const LABEL = Object.fromEntries(COMMANDS.map((c) => [c.type, c.label])) as Record<
  ScreenCommand,
  string
>;

const fmtDuration = (sec: unknown) => {
  if (typeof sec !== "number") return "—";
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};
const mb = (v: unknown) =>
  typeof v === "number" ? (v >= 1024 ? `${(v / 1024).toFixed(1)} GB` : `${Math.round(v)} MB`) : "—";

function StatusBadge({ s }: { s: ScreenCommandDTO["status"] }) {
  if (s === "acked") return <Badge variant="success">Done</Badge>;
  if (s === "failed") return <Badge variant="destructive">Failed</Badge>;
  if (s === "expired") return <Badge variant="outline">Expired</Badge>;
  if (s === "delivered") return <Badge variant="secondary">Delivered</Badge>;
  return <Badge variant="secondary">Sent</Badge>;
}

export function ScreenCommands({ screen }: { screen: ScreenDTO }) {
  const { property, can } = useSession();
  const pid = property?.id;
  const qc = useQueryClient();
  const key = ["screen-commands", screen.id];
  const list = useQuery({
    queryKey: key,
    queryFn: () =>
      api
        .get<{ items: ScreenCommandDTO[] }>(`/api/properties/${pid}/screens/${screen.id}/commands`)
        .then((r) => r.items),
    enabled: Boolean(pid),
    refetchInterval: (q) =>
      q.state.data?.some((c) => c.status === "pending" || c.status === "delivered")
        ? 2_000
        : 15_000,
  });
  const send = useMutation({
    mutationFn: (type: ScreenCommand) =>
      api.post(`/api/properties/${pid}/screens/${screen.id}/commands`, { type }),
    onSuccess: (_d, type) => {
      toast.success(`${LABEL[type]} sent to ${screen.name}`);
      void qc.invalidateQueries({ queryKey: key });
    },
  });

  return (
    <div className="space-y-3">
      {can("screen:command") && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {COMMANDS.map((c) => (
            <Button
              key={c.type}
              type="button"
              variant="outline"
              size="sm"
              title={c.hint}
              disabled={send.isPending || screen.status !== "active"}
              onClick={() => send.mutate(c.type)}
            >
              <c.icon className="h-4 w-4" /> {c.label}
            </Button>
          ))}
        </div>
      )}
      {list.data && list.data.length > 0 && (
        <ul className="max-h-40 space-y-1 overflow-auto text-xs">
          {list.data.map((c) => (
            <li
              key={c.id}
              className="flex items-center justify-between gap-2 rounded-md bg-muted/40 px-2 py-1"
            >
              <span>
                <span className="font-medium">{LABEL[c.type]}</span>{" "}
                <span className="text-muted-foreground">
                  {formatDistanceToNow(new Date(c.createdAt), { addSuffix: true })}
                  {c.issuedByName ? ` · ${c.issuedByName}` : ""}
                  {c.status === "failed" && typeof c.result?.error === "string"
                    ? ` · ${c.result.error}`
                    : ""}
                </span>
              </span>
              <StatusBadge s={c.status} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Health panel + 24h memory trend (catches leaks before they freeze a screen). */
export function ScreenHealth({ screen }: { screen: ScreenDTO }) {
  const { property } = useSession();
  const pid = property?.id;
  const t = screen.telemetry;
  const history = useQuery({
    queryKey: ["screen-heartbeats", screen.id],
    queryFn: () =>
      api
        .get<{ items: HeartbeatPointDTO[] }>(
          `/api/properties/${pid}/screens/${screen.id}/heartbeats`,
          { hours: 24 },
        )
        .then((r) => r.items),
    enabled: Boolean(pid),
  });
  const mem = (history.data ?? [])
    .map((p) => p.appMemoryMb)
    .filter((v): v is number => typeof v === "number");
  const first = mem.slice(0, Math.max(1, Math.floor(mem.length / 6)));
  const last = mem.slice(-Math.max(1, Math.floor(mem.length / 6)));
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
  const growth = mem.length >= 12 ? avg(last) - avg(first) : null;
  const max = Math.max(1, ...mem);

  const rows: [string, string][] = [
    ["Device", t.model ?? "—"],
    ["Android", t.androidVersion ?? "—"],
    ["App", `${t.appVersion ?? "—"}${t.buildNumber ? ` (${t.buildNumber})` : ""}`],
    ["Resolution", t.resolution ?? "—"],
    ["Uptime", `${fmtDuration(t.uptimeSec)} app · ${fmtDuration(t.deviceUptimeSec)} device`],
    ["Free storage", mb(t.freeStorageMb)],
    ["Media cache", mb(t.cacheMb)],
    ["Memory", `${mb(t.appMemoryMb)} app · ${mb(t.availMemoryMb)} free`],
    [
      "Network",
      `${t.networkType ?? "—"} · LAN ${t.ip ?? "—"}${t.publicIp ? ` · via ${t.publicIp}` : ""}`,
    ],
    ["Realtime", t.realtime ?? "—"],
    [
      "Updates",
      [
        t.channel ? `OTA ${t.channel}` : null,
        t.otaUpdateId ? t.otaUpdateId.slice(0, 8) : "embedded",
        t.updateStatus,
      ]
        .filter(Boolean)
        .join(" · "),
    ],
    [
      "Kiosk",
      t.kioskActive ? "On" : t.deviceOwner ? "Off (device owner)" : "Off (not provisioned)",
    ],
    [
      "Content",
      screen.contentVersion >= screen.propertyContentVersion
        ? "Up to date"
        : `Behind (v${screen.contentVersion} of v${screen.propertyContentVersion})`,
    ],
  ];

  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md bg-muted/50 p-3 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="truncate">{v}</dd>
          </div>
        ))}
      </dl>
      {t.lastError && (
        <p className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">
          Last error: {t.lastError}
        </p>
      )}
      {mem.length > 1 && (
        <div>
          <div className="mb-1 flex justify-between text-xs text-muted-foreground">
            <span>App memory, last 24h</span>
            {growth !== null && (
              <span className={growth > 50 ? "text-warning" : ""}>
                {growth > 0 ? `+${Math.round(growth)}` : Math.round(growth)} MB trend
              </span>
            )}
          </div>
          <svg
            viewBox={`0 0 ${mem.length} 40`}
            preserveAspectRatio="none"
            className="h-10 w-full"
            role="img"
            aria-label="App memory over the last 24 hours"
          >
            <polyline
              fill="none"
              stroke="currentColor"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
              className="text-primary"
              points={mem.map((v, i) => `${i},${40 - (v / max) * 38}`).join(" ")}
            />
          </svg>
        </div>
      )}
    </div>
  );
}
