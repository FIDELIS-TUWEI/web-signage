"use client";

import type { MediaDTO, MediaKind, Paginated } from "@pulse/shared";
import { useQuery } from "@tanstack/react-query";
import { Film, ImageIcon, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { usePropertyId } from "@/lib/content-api";
import { cn } from "@/lib/utils";
import { MediaUploader } from "./media-uploader";

export function useMediaItem(id: string | null | undefined) {
  const pid = usePropertyId();
  return useQuery({
    queryKey: ["media", pid, "item", id],
    queryFn: () =>
      api.get<{ media: MediaDTO }>(`/api/properties/${pid}/media/${id}`).then((r) => r.media),
    enabled: Boolean(id),
    staleTime: 5 * 60_000,
  });
}

export function MediaThumb({
  media,
  className,
}: {
  media: MediaDTO | undefined;
  className?: string;
}) {
  if (!media) return <div className={cn("flex items-center justify-center bg-muted", className)} />;
  const src = media.renditions.thumb ?? media.url;
  return (
    <div className={cn("relative overflow-hidden bg-muted", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" />
      {media.kind === "video" && (
        <Film
          className="absolute bottom-1 right-1 h-4 w-4 text-white drop-shadow"
          aria-label="Video"
        />
      )}
    </div>
  );
}

/** Form control: shows the selected media and opens the library to change it. */
export function MediaField({
  value,
  onChange,
  kind,
  disabled,
  label = "Choose",
}: {
  value: string | null | undefined;
  onChange(id: string | null): void;
  kind?: MediaKind;
  disabled?: boolean;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = useMediaItem(value);
  return (
    <div className="flex items-center gap-3">
      {value ? (
        <MediaThumb media={selected.data} className="h-16 w-28 shrink-0 rounded-md border" />
      ) : (
        <div className="flex h-16 w-28 shrink-0 items-center justify-center rounded-md border border-dashed text-muted-foreground">
          {kind === "video" ? <Film className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />}
        </div>
      )}
      <div className="flex flex-col gap-1">
        <span className="max-w-48 truncate text-sm">
          {value ? (selected.data?.title ?? "…") : "None"}
        </span>
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => setOpen(true)}
          >
            {value ? "Change" : label}
          </Button>
          {value && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={disabled}
              onClick={() => onChange(null)}
              aria-label="Remove"
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
      <MediaPickerDialog
        open={open}
        onOpenChange={setOpen}
        kind={kind}
        onPick={(m) => {
          onChange(m.id);
          setOpen(false);
        }}
      />
    </div>
  );
}

export function MediaPickerDialog({
  open,
  onOpenChange,
  kind,
  onPick,
}: {
  open: boolean;
  onOpenChange(o: boolean): void;
  kind?: MediaKind;
  onPick(m: MediaDTO): void;
}) {
  const pid = usePropertyId();
  const [q, setQ] = useState("");
  const list = useQuery({
    queryKey: ["media", pid, "list", { kind, q, page: 1 }],
    queryFn: () =>
      api.get<Paginated<MediaDTO>>(`/api/properties/${pid}/media`, { kind, q, limit: 60 }),
    enabled: open,
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Choose {kind ?? "media"}</DialogTitle>
        </DialogHeader>
        <MediaUploader compact accept={kind ? `${kind}/*` : undefined} onUploaded={onPick} />
        <Input
          placeholder="Search library"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search media"
        />
        <div className="grid max-h-[50vh] grid-cols-2 gap-3 overflow-auto sm:grid-cols-4">
          {list.isPending
            ? Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="aspect-video w-full" />
              ))
            : list.data?.items.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onPick(m)}
                  className="group overflow-hidden rounded-md border text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <MediaThumb
                    media={m}
                    className="aspect-video w-full transition-opacity group-hover:opacity-80"
                  />
                  <div className="truncate px-2 py-1 text-xs">{m.title}</div>
                </button>
              ))}
        </div>
        {list.data && list.data.items.length === 0 && (
          <p className="text-center text-sm text-muted-foreground">
            Nothing here yet — upload above.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
