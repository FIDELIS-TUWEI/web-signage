"use client";

import type { AuditLogDTO, Paginated } from "@pulse/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { Fragment, useState } from "react";
import { EmptyState, ErrorState, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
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

const ENTITY_TYPES = [
  "event",
  "promotion",
  "playlist",
  "forex_board",
  "media",
  "user",
  "auth",
  "property",
  "zone",
  "venue",
  "audit",
] as const;
const LIMIT = 50;

function toIso(date: string, endOfDay = false) {
  if (!date) return undefined;
  return new Date(`${date}T${endOfDay ? "23:59:59" : "00:00:00"}`).toISOString();
}

export function AuditPage() {
  const { properties, can } = useSession();
  const [page, setPage] = useState(1);
  const [propertyId, setPropertyId] = useState<string>("all");
  const [entityType, setEntityType] = useState<string>("all");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const filters = {
    propertyId: propertyId === "all" ? undefined : propertyId,
    entityType: entityType === "all" ? undefined : entityType,
    action: /^[a-z_.]+$/.test(action.trim()) ? action.trim() : undefined,
    from: toIso(from),
    to: toIso(to, true),
  };

  const q = useQuery({
    queryKey: ["audit", filters, page],
    queryFn: () =>
      api.get<Paginated<AuditLogDTO>>("/api/audit", { ...filters, page, limit: LIMIT }),
    placeholderData: keepPreviousData,
  });

  const exportUrl = `/api/audit/export?${new URLSearchParams(
    Object.entries(filters).filter((e): e is [string, string] => Boolean(e[1])),
  ).toString()}`;
  const pages = q.data ? Math.max(1, Math.ceil(q.data.total / LIMIT)) : 1;
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every sign-in, change and command — who, what and when. Entries are kept for the configured retention period."
        actions={
          can("audit:export") && (
            <Button variant="outline" asChild>
              <a href={exportUrl}>
                <Download className="h-4 w-4" /> Export CSV
              </a>
            </Button>
          )
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-1">
          <Label>Property</Label>
          <Select value={propertyId} onValueChange={reset(setPropertyId)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All my properties</SelectItem>
              {properties.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Type</Label>
          <Select value={entityType} onValueChange={reset(setEntityType)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {ENTITY_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="action">Action</Label>
          <Input
            id="action"
            placeholder="e.g. auth.login_failed"
            value={action}
            onChange={(e) => reset(setAction)(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="from">From</Label>
          <Input
            id="from"
            type="date"
            value={from}
            onChange={(e) => reset(setFrom)(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="to">To</Label>
          <Input id="to" type="date" value={to} onChange={(e) => reset(setTo)(e.target.value)} />
        </div>
      </div>

      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : q.data.items.length === 0 ? (
        <EmptyState title="No entries match these filters" />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-40">When</TableHead>
                  <TableHead>Who</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead className="hidden md:table-cell">Item</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {q.data.items.map((a) => {
                  const hasDetail = Boolean(a.changes || a.meta);
                  return (
                    <Fragment key={a.id}>
                      <TableRow
                        className={hasDetail ? "cursor-pointer" : undefined}
                        onClick={() => hasDetail && setExpanded(expanded === a.id ? null : a.id)}
                        aria-expanded={hasDetail ? expanded === a.id : undefined}
                      >
                        <TableCell className="whitespace-nowrap text-sm">
                          {format(new Date(a.at), "d MMM yyyy HH:mm:ss")}
                        </TableCell>
                        <TableCell className="text-sm">
                          {a.actor.label}
                          {a.actor.type !== "user" && (
                            <span className="ml-1 text-xs text-muted-foreground">
                              ({a.actor.type})
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{a.action}</TableCell>
                        <TableCell className="hidden text-sm md:table-cell">
                          <span className="text-muted-foreground">{a.entity.type}</span>{" "}
                          {a.entity.label}
                        </TableCell>
                      </TableRow>
                      {expanded === a.id && (
                        <TableRow>
                          <TableCell colSpan={4} className="bg-muted/40">
                            <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all text-xs">
                              {JSON.stringify({ changes: a.changes, meta: a.meta }, null, 2)}
                            </pre>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
            <span>
              {q.data.total.toLocaleString()} entries · page {page} of {pages}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                aria-label="Previous page"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
                aria-label="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
