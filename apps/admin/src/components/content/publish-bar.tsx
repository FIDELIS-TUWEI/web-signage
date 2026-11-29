"use client";

import type { PublishableDTO } from "@pulse/shared";
import { formatDistanceToNow } from "date-fns";
import { History, Loader2, MoreHorizontal, RotateCcw, Send, Undo2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type PublishAction, useRevisions } from "@/lib/content-api";
import { useSession } from "@/lib/session-context";
import { useFormatInPropertyTz } from "./datetime-field";
import { PublishStatusBadge } from "./status-badge";

/**
 * Sticky action bar for draft/publish content. Only "Publish" (and rollback /
 * unpublish) changes what screens show — saving keeps changes as a draft.
 */
export function PublishBar({
  item,
  itemBase,
  dirty,
  saving,
  onSave,
  onAction,
  acting,
  extra,
}: {
  item: PublishableDTO<unknown> | null;
  itemBase: string | null;
  dirty: boolean;
  saving: boolean;
  onSave(): void;
  onAction(action: PublishAction, version?: number): void;
  acting: boolean;
  extra?: React.ReactNode;
}) {
  const { can } = useSession();
  const [historyOpen, setHistoryOpen] = useState(false);
  const canWrite = can("content:write");
  const canPublish = can("content:publish");
  const readOnly = !canWrite || item?.status === "archived";
  const canGoLive = Boolean(item) && !dirty && (item!.hasUnpublishedChanges || !item!.published);

  return (
    <div className="sticky bottom-0 z-20 -mx-4 mt-6 flex flex-wrap items-center gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
      <div className="mr-auto flex items-center gap-2 text-sm">
        {item ? (
          <PublishStatusBadge item={item} />
        ) : (
          <span className="text-muted-foreground">New — not saved yet</span>
        )}
        {item?.publishedAt && (
          <span className="hidden text-muted-foreground sm:inline">
            v{item.version} · published{" "}
            {formatDistanceToNow(new Date(item.publishedAt), { addSuffix: true })}
          </span>
        )}
        {dirty && <span className="text-warning">Unsaved changes</span>}
      </div>
      {extra}
      {!readOnly && (
        <Button variant="outline" onClick={onSave} disabled={saving || (!dirty && Boolean(item))}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save draft
        </Button>
      )}
      {canPublish && item && item.status !== "archived" && (
        <Button
          onClick={() => onAction("publish")}
          disabled={acting || !canGoLive}
          title={dirty ? "Save your changes first" : undefined}
        >
          {acting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{" "}
          Publish
        </Button>
      )}
      {item && itemBase && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="More actions">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setHistoryOpen(true)}>
              <History className="mr-2 h-4 w-4" /> Version history
            </DropdownMenuItem>
            {canWrite && Boolean(item.published) && item.hasUnpublishedChanges && (
              <DropdownMenuItem onSelect={() => onAction("discard")}>
                <Undo2 className="mr-2 h-4 w-4" /> Discard unpublished edits
              </DropdownMenuItem>
            )}
            {canPublish && item.version > 1 && (
              <DropdownMenuItem onSelect={() => onAction("rollback")}>
                <RotateCcw className="mr-2 h-4 w-4" /> Roll back to previous version
              </DropdownMenuItem>
            )}
            {canPublish && Boolean(item.published) && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive"
                  onSelect={() => onAction("unpublish")}
                >
                  Take off screens
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {itemBase && (
        <HistoryDialog
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          base={itemBase}
          currentVersion={item?.version ?? 0}
          canRollback={canPublish}
          onRollback={(v) => {
            setHistoryOpen(false);
            onAction("rollback", v);
          }}
        />
      )}
    </div>
  );
}

function HistoryDialog({
  open,
  onOpenChange,
  base,
  currentVersion,
  canRollback,
  onRollback,
}: {
  open: boolean;
  onOpenChange(o: boolean): void;
  base: string;
  currentVersion: number;
  canRollback: boolean;
  onRollback(version: number): void;
}) {
  const revs = useRevisions(base, open);
  const fmt = useFormatInPropertyTz();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Version history</DialogTitle>
          <DialogDescription>
            Each publish is saved. Restoring a version publishes it again.
          </DialogDescription>
        </DialogHeader>
        {revs.isPending ? (
          <Loader2 className="mx-auto h-5 w-5 animate-spin" />
        ) : !revs.data?.items.length ? (
          <p className="text-sm text-muted-foreground">Not published yet.</p>
        ) : (
          <ul className="max-h-80 divide-y overflow-auto text-sm">
            {revs.data.items.map((r) => (
              <li key={r.version} className="flex items-center justify-between gap-3 py-2">
                <div>
                  <div className="font-medium">
                    v{r.version}{" "}
                    {r.version === currentVersion && (
                      <span className="text-xs text-success">(current)</span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {fmt(r.publishedAt)} · {r.publishedByName ?? "Unknown"}
                    {r.kind === "rollback" &&
                      r.rolledBackFrom &&
                      ` · restored v${r.rolledBackFrom}`}
                  </div>
                </div>
                {canRollback && r.version !== currentVersion && (
                  <Button size="sm" variant="outline" onClick={() => onRollback(r.version)}>
                    Restore
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
