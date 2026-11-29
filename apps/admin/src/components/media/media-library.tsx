"use client";

import type { MediaDTO, MediaKind, MediaUsage, Paginated } from "@pulse/shared";
import { ApiClientError } from "@pulse/shared/api-client";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { usePropertyId } from "@/lib/content-api";
import { formatBytes } from "@/lib/media-upload";
import { useSession } from "@/lib/session-context";
import { MediaThumb } from "./media-picker";
import { MediaUploader } from "./media-uploader";

const LIMIT = 48;
const USAGE_HREF: Record<MediaUsage["type"], (id: string) => string> = {
  event: (id) => `/events/${id}`,
  promotion: (id) => `/promotions/${id}`,
  playlist: (id) => `/playlists/${id}`,
  property: () => `/settings`,
};

function MediaDetail({ media, onClose }: { media: MediaDTO | null; onClose(): void }) {
  const pid = usePropertyId();
  const qc = useQueryClient();
  const { can } = useSession();
  const [title, setTitle] = useState("");
  const detail = useQuery({
    queryKey: ["media", pid, "item", media?.id],
    queryFn: () =>
      api.get<{ media: MediaDTO; usage: MediaUsage[] }>(
        `/api/properties/${pid}/media/${media!.id}`,
      ),
    enabled: Boolean(media),
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["media", pid] });
  const rename = useMutation({
    mutationFn: () => api.patch(`/api/properties/${pid}/media/${media!.id}`, { title }),
    onSuccess: () => {
      toast.success("Renamed");
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: () => api.del(`/api/properties/${pid}/media/${media!.id}`),
    onSuccess: () => {
      toast.success("Deleted");
      refresh();
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiClientError && err.status === 409) void detail.refetch();
    },
  });
  const usage = detail.data?.usage ?? [];
  const m = detail.data?.media ?? media;

  return (
    <Dialog open={Boolean(media)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        {m && (
          <>
            <DialogHeader>
              <DialogTitle className="truncate">{m.title}</DialogTitle>
            </DialogHeader>
            {m.kind === "video" ? (
              <video
                src={m.renditions.sd ?? m.url}
                poster={m.renditions.poster ?? undefined}
                controls
                className="max-h-80 w-full rounded-md bg-black"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={m.renditions.sd ?? m.url}
                alt={m.title}
                className="max-h-80 w-full rounded-md bg-muted object-contain"
              />
            )}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
              <dt className="text-muted-foreground">Size</dt>
              <dd>{formatBytes(m.bytes)}</dd>
              <dt className="text-muted-foreground">Dimensions</dt>
              <dd>{m.width && m.height ? `${m.width}×${m.height}` : "—"}</dd>
              {m.durationSec != null && (
                <>
                  <dt className="text-muted-foreground">Duration</dt>
                  <dd>{m.durationSec}s</dd>
                </>
              )}
              <dt className="text-muted-foreground">Uploaded</dt>
              <dd>{format(new Date(m.createdAt), "d MMM yyyy")}</dd>
            </dl>
            <div>
              <p className="mb-1 text-sm font-medium">Used in</p>
              {usage.length ? (
                <ul className="space-y-1 text-sm">
                  {usage.map((u) => (
                    <li key={`${u.type}-${u.id}`}>
                      <Link
                        href={USAGE_HREF[u.type](u.id)}
                        className="text-primary underline-offset-4 hover:underline"
                      >
                        {u.label}
                      </Link>{" "}
                      <span className="text-xs capitalize text-muted-foreground">({u.type})</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Not used anywhere.</p>
              )}
            </div>
            {can("media:write") && (
              <form
                className="flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (title.trim()) rename.mutate();
                }}
              >
                <div className="flex-1 space-y-1">
                  <Label htmlFor="media-title">Title</Label>
                  <Input
                    id="media-title"
                    placeholder={m.title}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <Button
                  type="submit"
                  variant="outline"
                  disabled={!title.trim() || rename.isPending}
                >
                  Rename
                </Button>
              </form>
            )}
            <DialogFooter>
              {can("media:delete") && (
                <Button
                  variant="destructive"
                  disabled={usage.length > 0 || remove.isPending}
                  title={usage.length ? "Remove it from the items above first" : undefined}
                  onClick={() => remove.mutate()}
                >
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function MediaLibrary() {
  const { property, can } = useSession();
  const [kind, setKind] = useState<MediaKind | "all">("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<MediaDTO | null>(null);
  const pid = property?.id;
  const list = useQuery({
    queryKey: ["media", pid, "list", { kind, q, page }],
    queryFn: () =>
      api.get<Paginated<MediaDTO>>(`/api/properties/${pid}/media`, {
        kind: kind === "all" ? undefined : kind,
        q,
        page,
        limit: LIMIT,
      }),
    enabled: Boolean(pid),
    placeholderData: keepPreviousData,
  });
  if (!property) return <EmptyState title="No property selected" />;
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / LIMIT)) : 1;

  return (
    <>
      <PageHeader
        title="Media library"
        description="Images and videos for this property. Videos are converted for screens automatically."
      />
      {can("media:write") && (
        <div className="mb-6">
          <MediaUploader />
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs
          value={kind}
          onValueChange={(v) => {
            setKind(v as MediaKind | "all");
            setPage(1);
          }}
        >
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="image">Images</TabsTrigger>
            <TabsTrigger value="video">Videos</TabsTrigger>
          </TabsList>
        </Tabs>
        <Input
          placeholder="Search by title"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          className="max-w-xs"
          aria-label="Search media"
        />
      </div>
      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.isPending ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="aspect-video w-full" />
          ))}
        </div>
      ) : list.data.items.length === 0 ? (
        <EmptyState title="No media yet" description="Upload your first image or video above." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {list.data.items.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelected(m)}
                className="group overflow-hidden rounded-lg border bg-card text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MediaThumb
                  media={m}
                  className="aspect-video w-full transition-opacity group-hover:opacity-80"
                />
                <div className="px-3 py-2">
                  <div className="truncate text-sm font-medium">{m.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {formatBytes(m.bytes)} · {m.usageCount ? `used in ${m.usageCount}` : "unused"}
                  </div>
                </div>
              </button>
            ))}
          </div>
          {pages > 1 && (
            <div className="mt-4 flex items-center justify-end gap-2 text-sm text-muted-foreground">
              Page {page} of {pages}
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
          )}
        </>
      )}
      <MediaDetail media={selected} onClose={() => setSelected(null)} />
    </>
  );
}
