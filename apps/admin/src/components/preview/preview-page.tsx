"use client";

import {
  type Manifest,
  type PropertyWeatherDTO,
  type ScreenDTO,
  zonedLocalToUtc,
  type ZoneDTO,
} from "@pulse/shared";
import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import { EmptyState, ErrorState, PageHeader } from "@/components/page-header";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session-context";

// react-native-web renders client-side only.
const PreviewPlayer = dynamic(() => import("./preview-player"), {
  ssr: false,
  loading: () => <Skeleton className="aspect-video w-full" />,
});

export function PreviewPage() {
  const { property } = useSession();
  const params = useSearchParams();
  const pid = property?.id;
  const [target, setTarget] = useState<string>(
    params.get("screen") ? `screen:${params.get("screen")}` : "",
  );
  const [source, setSource] = useState<"draft" | "published">("draft");
  const [simulate, setSimulate] = useState("");

  const zones = useQuery({
    queryKey: ["zones", pid],
    queryFn: () =>
      api.get<{ items: ZoneDTO[] }>(`/api/properties/${pid}/zones`).then((r) => r.items),
    enabled: Boolean(pid),
  });
  const screens = useQuery({
    queryKey: ["screens", pid],
    queryFn: () =>
      api.get<{ items: ScreenDTO[] }>(`/api/properties/${pid}/screens`).then((r) => r.items),
    enabled: Boolean(pid),
  });
  const effectiveTarget = target || (zones.data?.[0] ? `zone:${zones.data[0].id}` : "");
  const [kind, id] = effectiveTarget.split(":");
  const manifest = useQuery({
    queryKey: ["preview", pid, effectiveTarget, source],
    queryFn: () =>
      api.get<Manifest>(`/api/properties/${pid}/preview`, {
        [kind === "screen" ? "screenId" : "zoneId"]: id,
        source,
      }),
    enabled: Boolean(pid && id),
    refetchOnWindowFocus: true,
  });

  const weather = useQuery({
    queryKey: ["weather", pid],
    queryFn: () => api.get<PropertyWeatherDTO>(`/api/properties/${pid}/weather`),
    enabled: Boolean(pid),
    staleTime: 10 * 60_000,
  });

  // Simulated clock keeps ticking from the chosen moment.
  const tz = property?.timezone ?? "Africa/Nairobi";
  const [offset, setOffset] = useState(0);
  const onSimulate = (value: string) => {
    setSimulate(value);
    setOffset(value ? zonedLocalToUtc(value, tz).getTime() - Date.now() : 0);
  };
  const nowFn = useCallback(() => new Date(Date.now() + offset), [offset]);

  if (!property) return <EmptyState title="No property selected" />;
  const screen = kind === "screen" ? screens.data?.find((s) => s.id === id) : undefined;
  const portrait = screen?.orientation === "portrait";

  return (
    <>
      <PageHeader
        title="Live preview"
        description="Exactly what a zone or screen will show — using the player's own templates and schedule logic."
      />
      <div className="mb-4 grid gap-3 md:grid-cols-[1fr_auto_auto]">
        <div className="space-y-1">
          <Label>Show</Label>
          <Select value={effectiveTarget} onValueChange={setTarget}>
            <SelectTrigger>
              <SelectValue placeholder="Choose a zone or screen" />
            </SelectTrigger>
            <SelectContent>
              {zones.data?.map((z) => (
                <SelectItem key={z.id} value={`zone:${z.id}`}>
                  Zone · {z.name}
                </SelectItem>
              ))}
              {screens.data?.map((s) => (
                <SelectItem key={s.id} value={`screen:${s.id}`}>
                  Screen · {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Content</Label>
          <Tabs value={source} onValueChange={(v) => setSource(v as "draft" | "published")}>
            <TabsList>
              <TabsTrigger value="draft">Drafts (before publishing)</TabsTrigger>
              <TabsTrigger value="published">Live now</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <div className="space-y-1">
          <Label htmlFor="sim">Simulate time ({tz})</Label>
          <Input
            id="sim"
            type="datetime-local"
            value={simulate}
            onChange={(e) => onSimulate(e.target.value)}
          />
        </div>
      </div>
      {!effectiveTarget ? (
        <EmptyState title="Add a zone first" description="Zones are managed in Settings." />
      ) : manifest.isError ? (
        <ErrorState error={manifest.error} onRetry={() => void manifest.refetch()} />
      ) : manifest.isPending ? (
        <Skeleton className="aspect-video w-full" />
      ) : (
        <PreviewPlayer
          key={`${effectiveTarget}:${source}:${offset}`}
          manifest={manifest.data}
          portrait={portrait}
          nowFn={nowFn}
          weather={weather.data?.weather ?? null}
        />
      )}
    </>
  );
}
