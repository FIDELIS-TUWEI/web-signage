"use client";

import type { AuditLogDTO, Paginated } from "@signage/shared";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session-context";

/**
 * Phase 1 dashboard: property context + recent activity. Screens online,
 * expiring content and stale forex tiles are added with their modules.
 */
export function DashboardOverview() {
  const { user, property, can } = useSession();
  const activity = useQuery({
    queryKey: ["audit", "recent", property?.id],
    queryFn: () =>
      api.get<Paginated<AuditLogDTO>>("/api/audit", { propertyId: property?.id, limit: 8 }),
    enabled: can("audit:read") && Boolean(property),
  });

  return (
    <>
      <PageHeader
        title={`Hello, ${user.name.split(" ")[0]}`}
        description={property ? property.name : "No property assigned yet"}
      />
      <div className="grid gap-4 md:grid-cols-3">
        {["Screens online", "Content expiring soon", "Forex rates"].map((t) => (
          <Card key={t}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{t}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Available once this module ships.
            </CardContent>
          </Card>
        ))}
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
