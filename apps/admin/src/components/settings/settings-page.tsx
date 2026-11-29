"use client";

import {
  type PropertyWeatherDTO,
  type VenueDTO,
  weatherIcon,
  weatherLabel,
  ZONE_KINDS,
  type ZoneDTO,
  type ZoneKind,
} from "@pulse/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { api } from "@/lib/api";
import { useSession } from "@/lib/session-context";

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

function ZonesCard({ propertyId }: { propertyId: string }) {
  const qc = useQueryClient();
  const key = ["zones", propertyId];
  const zones = useQuery({
    queryKey: key,
    queryFn: () => api.get<{ items: ZoneDTO[] }>(`/api/properties/${propertyId}/zones`),
  });
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ZoneKind>("lobby");
  const add = useMutation({
    mutationFn: () =>
      api.post(`/api/properties/${propertyId}/zones`, { name, slug: slugify(name), kind }),
    onSuccess: () => {
      setName("");
      toast.success("Zone added");
      void qc.invalidateQueries({ queryKey: key });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/api/properties/${propertyId}/zones/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: key }),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Zones</CardTitle>
        <CardDescription>
          Areas screens are grouped into, e.g. Lobby, Reception, Restaurant.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim().length >= 2) add.mutate();
          }}
        >
          <div className="min-w-40 flex-1 space-y-1">
            <Label htmlFor="zone-name">Name</Label>
            <Input
              id="zone-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Main lobby"
            />
          </div>
          <div className="w-40 space-y-1">
            <Label>Kind</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as ZoneKind)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ZONE_KINDS.map((k) => (
                  <SelectItem key={k} value={k} className="capitalize">
                    {k}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" disabled={add.isPending}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </form>
        {zones.isError ? (
          <ErrorState error={zones.error} onRetry={() => void zones.refetch()} />
        ) : zones.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : zones.data.items.length === 0 ? (
          <EmptyState title="No zones yet" />
        ) : (
          <ul className="divide-y rounded-md border">
            {zones.data.items.map((z) => (
              <li key={z.id} className="flex items-center justify-between px-3 py-2 text-sm">
                <span>
                  {z.name}{" "}
                  <span className="text-xs capitalize text-muted-foreground">· {z.kind}</span>
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete ${z.name}`}
                  onClick={() => remove.mutate(z.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function VenuesCard({ propertyId }: { propertyId: string }) {
  const qc = useQueryClient();
  const key = ["venues", propertyId];
  const venues = useQuery({
    queryKey: key,
    queryFn: () => api.get<{ items: VenueDTO[] }>(`/api/properties/${propertyId}/venues`),
  });
  const [name, setName] = useState("");
  const [floor, setFloor] = useState("");
  const add = useMutation({
    mutationFn: () =>
      api.post(`/api/properties/${propertyId}/venues`, { name, floor: floor || undefined }),
    onSuccess: () => {
      setName("");
      setFloor("");
      toast.success("Venue added");
      void qc.invalidateQueries({ queryKey: key });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/api/properties/${propertyId}/venues/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: key }),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Venues</CardTitle>
        <CardDescription>Meeting rooms and function spaces used by events.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim().length >= 2) add.mutate();
          }}
        >
          <div className="min-w-40 flex-1 space-y-1">
            <Label htmlFor="venue-name">Name</Label>
            <Input
              id="venue-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Kilimanjaro Room"
            />
          </div>
          <div className="w-28 space-y-1">
            <Label htmlFor="venue-floor">Floor</Label>
            <Input
              id="venue-floor"
              value={floor}
              onChange={(e) => setFloor(e.target.value)}
              placeholder="2"
            />
          </div>
          <Button type="submit" disabled={add.isPending}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </form>
        {venues.isError ? (
          <ErrorState error={venues.error} onRetry={() => void venues.refetch()} />
        ) : venues.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : venues.data.items.length === 0 ? (
          <EmptyState title="No venues yet" />
        ) : (
          <ul className="divide-y rounded-md border">
            {venues.data.items.map((v) => (
              <li key={v.id} className="flex items-center justify-between px-3 py-2 text-sm">
                <span>
                  {v.name}{" "}
                  {v.floor && (
                    <span className="text-xs text-muted-foreground">· Floor {v.floor}</span>
                  )}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete ${v.name}`}
                  onClick={() => remove.mutate(v.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function MaintenancePinCard({ propertyId }: { propertyId: string }) {
  const qc = useQueryClient();
  const key = ["maintenance-pin", propertyId];
  const status = useQuery({
    queryKey: key,
    queryFn: () => api.get<{ set: boolean }>(`/api/properties/${propertyId}/maintenance-pin`),
  });
  const [pin, setPin] = useState("");
  const save = useMutation({
    mutationFn: (value: string | null) =>
      api.put<{ set: boolean }>(`/api/properties/${propertyId}/maintenance-pin`, { pin: value }),
    onSuccess: (r) => {
      setPin("");
      toast.success(
        r.set
          ? "PIN saved — screens pick it up on their next sync"
          : "PIN removed — maintenance menu locked",
      );
      void qc.invalidateQueries({ queryKey: key });
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Screen maintenance PIN</CardTitle>
        <CardDescription>
          Unlocks the hidden menu on screens (5 taps top-left, or ↑↑↓↓←→←→ on the remote). Works
          offline. Share it only with IT staff.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm">
          Status:{" "}
          {status.isPending ? (
            "…"
          ) : status.data?.set ? (
            <span className="font-medium text-success">PIN set</span>
          ) : (
            <span className="font-medium text-warning">Not set — menu locked</span>
          )}
        </p>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (/^\d{4,8}$/.test(pin)) save.mutate(pin);
            else toast.error("Use 4 to 8 digits");
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="mpin">{status.data?.set ? "New PIN" : "PIN"}</Label>
            <Input
              id="mpin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              className="w-40"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            />
          </div>
          <Button type="submit" disabled={save.isPending}>
            Save PIN
          </Button>
          {status.data?.set && (
            <Button
              type="button"
              variant="ghost"
              disabled={save.isPending}
              onClick={() => save.mutate(null)}
            >
              Remove
            </Button>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

function WeatherCard({ propertyId }: { propertyId: string }) {
  const qc = useQueryClient();
  const key = ["weather", propertyId];
  const current = useQuery({
    queryKey: key,
    queryFn: () => api.get<PropertyWeatherDTO>(`/api/properties/${propertyId}/weather`),
  });
  const loc = current.data?.location;
  const [edit, setEdit] = useState<{ label: string; coords: string } | null>(null);
  const form = edit ?? {
    label: loc?.label ?? "",
    coords: loc ? `${loc.lat}, ${loc.lon}` : "",
  };
  const save = useMutation({
    mutationFn: (location: { lat: number; lon: number; label: string } | null) =>
      api.put<PropertyWeatherDTO>(`/api/properties/${propertyId}/weather`, { location }),
    onSuccess: (r) => {
      setEdit(null);
      qc.setQueryData(key, r);
      toast.success(
        r.location
          ? r.weather
            ? "Weather on — screens update within a few seconds"
            : "Location saved, but no forecast came back yet. Check the coordinates"
          : "Weather turned off",
      );
    },
  });
  const w = current.data?.weather;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Weather</CardTitle>
        <CardDescription>
          Forecast shown on clock slides (turn on &quot;Show weather&quot; on the slide) and, per
          screen, next to the clock. Data: MET Norway, refreshed every 30 minutes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {w ? (
          <p className="text-sm">
            <span className="mr-1 text-lg">{weatherIcon(w.current.symbol)}</span>
            <span className="font-medium">{w.current.tempC}°C</span> ·{" "}
            {weatherLabel(w.current.symbol)} in {w.location}
            {w.today ? ` · High ${w.today.maxC}° / Low ${w.today.minC}°` : ""}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            {current.isPending ? "…" : loc ? "No forecast available right now." : "Weather is off."}
          </p>
        )}
        <form
          className="grid gap-2 sm:grid-cols-[1fr_1.3fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            const m = /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(form.coords);
            const lat = m ? Number(m[1]) : NaN;
            const lon = m ? Number(m[2]) : NaN;
            if (!form.label.trim()) return toast.error("Give the place a name, e.g. Nairobi");
            if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180))
              return toast.error("Paste coordinates like -1.3192, 36.9278");
            save.mutate({ lat, lon, label: form.label.trim() });
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="wlabel">Shown as</Label>
            <Input
              id="wlabel"
              maxLength={60}
              placeholder="Nairobi"
              value={form.label}
              onChange={(e) => setEdit({ ...form, label: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="wcoords">Latitude, longitude</Label>
            <Input
              id="wcoords"
              inputMode="decimal"
              placeholder="-1.3192, 36.9278"
              value={form.coords}
              onChange={(e) => setEdit({ ...form, coords: e.target.value })}
            />
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={save.isPending}>
              Save
            </Button>
            {loc && (
              <Button variant="ghost" disabled={save.isPending} onClick={() => save.mutate(null)}>
                Turn off
              </Button>
            )}
          </div>
        </form>
        <p className="text-xs text-muted-foreground">
          Tip: in Google Maps, right-click the hotel and click the coordinates to copy them.
        </p>
      </CardContent>
    </Card>
  );
}

export function SettingsPage() {
  const { property, can } = useSession();
  if (!property) return <EmptyState title="No property selected" />;
  return (
    <>
      <PageHeader
        title="Settings"
        description={`${property.name} · timezone ${property.timezone}`}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <ZonesCard propertyId={property.id} />
        <VenuesCard propertyId={property.id} />
        {can("screen:manage") && <MaintenancePinCard propertyId={property.id} />}
        {can("screen:manage") && <WeatherCard propertyId={property.id} />}
      </div>
    </>
  );
}
