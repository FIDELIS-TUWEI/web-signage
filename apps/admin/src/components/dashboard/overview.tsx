"use client";

import type { AuditLogDTO, DashboardDTO, Paginated } from "@pulse/shared";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { AlertTriangle, CalendarClock, Coins, Monitor, Send } from "lucide-react";
import Link from "next/link";
import { useFormatInPropertyTz } from "@/components/content/datetime-field";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session-context";
import { cn } from "@/lib/utils";

function Tile({
  title,
  icon: Icon,
  href,
  warn,
  children,
}: {
  title: string;
  icon: typeof Monitor;
  href?: string;
  warn?: boolean;
  children: React.ReactNode;
}) {
  const body = (
    <Card
      className={cn(
        "h-full transition-colors",
        href && "hover:border-primary",
        warn && "border-warning/50",
      )}
    >
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <Icon
          className={cn("h-4 w-4", warn ? "text-warning" : "text-muted-foreground")}
          aria-hidden
        />
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function DashboardOverview() {
  const { user, property, can } = useSession();
  const fmt = useFormatInPropertyTz();
  const pid = property?.id;
  const dash = useQuery({
    queryKey: ["dashboard", pid],
    queryFn: () => api.get<DashboardDTO>(`/api/properties/${pid}/dashboard`),
    enabled: Boolean(pid),
    refetchInterval: 60_000,
  });
  const activity = useQuery({
    queryKey: ["audit", "recent", pid],
    queryFn: () => api.get<Paginated<AuditLogDTO>>("/api/audit", { propertyId: pid, limit: 8 }),
    enabled: can("audit:read") && Boolean(pid),
  });

  if (!property)
    return (
      <EmptyState
        title="No property assigned yet"
        description="Ask your IT Manager to give you access to a property."
      />
    );
  const d = dash.data;

  return (
    <>
      <PageHeader title={`Hello, ${user.name.split(" ")[0]}`} description={property.name} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile title="Screens online" icon={Monitor}>
          {d ? (
            <p className="text-2xl font-semibold">
              {d.screens.online}
              <span className="text-base font-normal text-muted-foreground">
                {" "}
                / {d.screens.total}
              </span>
            </p>
          ) : (
            <Skeleton className="h-8 w-20" />
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            {!d
              ? " "
              : d.screens.total === 0
                ? "No screens paired yet"
                : d.screens.online === d.screens.total
                  ? "All screens online"
                  : `${d.screens.total - d.screens.online} offline (no heartbeat for 2 min)`}
          </p>
        </Tile>
        <Tile title="Live content" icon={Send} href="/playlists">
          {d ? (
            <>
              <p className="text-2xl font-semibold">
                {d.counts.eventsLive + d.counts.promotionsLive}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {d.counts.eventsLive} events · {d.counts.promotionsLive} promotions ·{" "}
                {d.counts.playlistsLive} playlists
              </p>
              {d.counts.unpublishedChanges > 0 && (
                <p className="mt-1 text-xs text-warning">
                  {d.counts.unpublishedChanges} item(s) with unpublished edits
                </p>
              )}
            </>
          ) : (
            <Skeleton className="h-8 w-20" />
          )}
        </Tile>
        <Tile title="Ending in 3 days" icon={CalendarClock} warn={Boolean(d?.expiringSoon.length)}>
          {d ? (
            d.expiringSoon.length ? (
              <ul className="space-y-1 text-sm">
                {d.expiringSoon.slice(0, 4).map((x) => (
                  <li key={x.id} className="truncate">
                    <Link
                      href={`/${x.type === "event" ? "events" : "promotions"}/${x.id}`}
                      className="hover:underline"
                    >
                      {x.title}
                    </Link>{" "}
                    <span className="text-xs text-muted-foreground">
                      {fmt(x.endsAt, { weekday: "short", hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Nothing ending soon.</p>
            )
          ) : (
            <Skeleton className="h-8 w-full" />
          )}
        </Tile>
        <Tile
          title="Forex rates"
          icon={d?.forex.isStale ? AlertTriangle : Coins}
          href="/forex"
          warn={d?.forex.isStale}
        >
          {d ? (
            <>
              <p className={cn("text-sm font-medium", d.forex.isStale && "text-warning")}>
                {d.forex.lastPublishedAt
                  ? `Updated ${formatDistanceToNow(new Date(d.forex.lastPublishedAt), { addSuffix: true })}`
                  : "Never published"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {d.forex.isStale
                  ? `Stale — older than ${d.forex.staleAfterHours}h. Tap to update.`
                  : `${d.forex.rateCount} currencies on screens`}
              </p>
            </>
          ) : (
            <Skeleton className="h-8 w-full" />
          )}
        </Tile>
      </div>

      {can("audit:read") && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">Recent activity</CardTitle>
          </CardHeader>
          <CardContent>
            {activity.isPending ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }, (_, i) => (
                  <Skeleton key={i} className="h-5 w-full" />
                ))}
              </div>
            ) : activity.data?.items.length ? (
              <ul className="divide-y text-sm">
                {activity.data.items.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-4 py-2">
                    <span className="min-w-0 truncate">
                      <span className="font-medium">{a.actor.label}</span>{" "}
                      <span className="text-muted-foreground">
                        {a.action.replace(/[._]/g, " ")}
                      </span>{" "}
                      {a.entity.label}
                    </span>
                    <time className="shrink-0 text-xs text-muted-foreground" dateTime={a.at}>
                      {formatDistanceToNow(new Date(a.at), { addSuffix: true })}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No activity yet.</p>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
