"use client";

import type { MediaDTO } from "@pulse/shared";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, UploadCloud, XCircle } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Progress } from "@/components/ui/progress";
import { usePropertyId } from "@/lib/content-api";
import { type UploadProgress, uploadFile } from "@/lib/media-upload";
import { cn } from "@/lib/utils";

/** Drop zone + file picker. Uploads run in parallel and each shows its own progress. */
export function MediaUploader({
  accept = "image/*,video/*",
  onUploaded,
  compact,
}: {
  accept?: string;
  onUploaded?(m: MediaDTO): void;
  compact?: boolean;
}) {
  const pid = usePropertyId();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Record<string, UploadProgress>>({});
  const [over, setOver] = useState(false);

  async function handle(files: FileList | File[]) {
    await Promise.all(
      [...files].map(async (file) => {
        const key = `${file.name}-${file.size}-${file.lastModified}`;
        try {
          const media = await uploadFile(pid, file, (p) => setItems((s) => ({ ...s, [key]: p })));
          onUploaded?.(media);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Upload failed";
          setItems((s) => ({
            ...s,
            [key]: { name: file.name, progress: 0, status: "error", error: msg },
          }));
          toast.error(msg);
        }
      }),
    );
    void qc.invalidateQueries({ queryKey: ["media", pid] });
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void handle(e.dataTransfer.files);
        }}
        className={cn(
          "flex w-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          compact ? "p-4" : "p-8",
          over && "border-primary bg-accent",
        )}
      >
        <UploadCloud className="h-6 w-6" aria-hidden />
        <span className="font-medium text-foreground">Drop files or click to upload</span>
        <span className="text-xs">
          Images (JPG, PNG, WebP, up to 20 MB) · Videos (MP4, MOV, WebM, up to 300 MB)
        </span>
      </button>
      <input
        ref={input}
        type="file"
        multiple
        accept={accept}
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handle(e.target.files);
          e.target.value = "";
        }}
      />
      {Object.entries(items).length > 0 && (
        <ul className="space-y-1.5">
          {Object.entries(items).map(([k, it]) => (
            <li key={k} className="flex items-center gap-2 text-xs">
              {it.status === "done" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
              ) : it.status === "error" ? (
                <XCircle className="h-4 w-4 shrink-0 text-destructive" />
              ) : (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              )}
              <span className="w-40 truncate">{it.name}</span>
              {it.status === "uploading" && (
                <Progress value={it.progress * 100} className="h-1.5 flex-1" />
              )}
              {it.status === "verifying" && (
                <span className="text-muted-foreground">Checking…</span>
              )}
              {it.status === "error" && (
                <span className="truncate text-destructive">{it.error}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
