"use client";

import type { PublishableDTO, PublishableKind } from "@pulse/shared";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EmptyState, ErrorState, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useContentList } from "@/lib/content-api";
import { useSession } from "@/lib/session-context";
import { PublishStatusBadge } from "./status-badge";

export interface Column<T> {
  header: string;
  cell(item: PublishableDTO<T>): React.ReactNode;
  className?: string;
}

type Filter = "active" | "published" | "draft" | "archived";

/** Shared list page for events, promotions and playlists. */
export function ContentList<T>({
  kind,
  title,
  description,
  routeBase,
  newLabel,
  primary,
  columns,
  emptyHint,
}: {
  kind: PublishableKind;
  title: string;
  description: string;
  routeBase: string;
  newLabel: string;
  primary(item: PublishableDTO<T>): string;
  columns: Column<T>[];
  emptyHint: string;
}) {
  const { property, can } = useSession();
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("active");
  const [q, setQ] = useState("");
  const list = useContentList<T>(kind, {
    status: filter === "active" ? undefined : filter,
    q: q || undefined,
  });

  if (!property) return <EmptyState title="No property selected" />;

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={
          can("content:write") && (
            <Button asChild>
              <Link href={`${routeBase}/new`}>
                <Plus className="h-4 w-4" /> {newLabel}
              </Link>
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
          <TabsList>
            <TabsTrigger value="active">All</TabsTrigger>
            <TabsTrigger value="published">Live</TabsTrigger>
            <TabsTrigger value="draft">Drafts</TabsTrigger>
            <TabsTrigger value="archived">Archived</TabsTrigger>
          </TabsList>
        </Tabs>
        <Input
          placeholder="Search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="max-w-xs"
          aria-label={`Search ${title}`}
        />
      </div>
      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : list.data.items.length === 0 ? (
        <EmptyState
          title={q ? "Nothing matches" : `No ${title.toLowerCase()} here`}
          description={q ? undefined : emptyHint}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                {columns.map((c) => (
                  <TableHead key={c.header} className={c.className}>
                    {c.header}
                  </TableHead>
                ))}
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.items.map((item) => (
                <TableRow
                  key={item.id}
                  className="cursor-pointer"
                  onClick={() => router.push(`${routeBase}/${item.id}`)}
                >
                  <TableCell className="font-medium">
                    <Link
                      href={`${routeBase}/${item.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="hover:underline"
                    >
                      {primary(item)}
                    </Link>
                  </TableCell>
                  {columns.map((c) => (
                    <TableCell key={c.header} className={c.className}>
                      {c.cell(item)}
                    </TableCell>
                  ))}
                  <TableCell>
                    <PublishStatusBadge item={item} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
