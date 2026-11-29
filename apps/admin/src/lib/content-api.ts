"use client";

import type { PublishableDTO, PublishableKind, RevisionDTO } from "@pulse/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "./api";
import { useSession } from "./session-context";

export const contentBase = (propertyId: string, kind: string) =>
  `/api/properties/${propertyId}/${kind}`;

/** Current property id, or throws — pages render an empty state before calling hooks. */
export function usePropertyId(): string {
  const { property } = useSession();
  if (!property) throw new Error("No property selected");
  return property.id;
}

export function useContentList<T>(
  kind: PublishableKind,
  params: { status?: string; q?: string } = {},
) {
  const pid = usePropertyId();
  return useQuery({
    queryKey: [kind, pid, "list", params],
    queryFn: () => api.get<{ items: PublishableDTO<T>[] }>(contentBase(pid, kind), params),
  });
}

export function useContentItem<T>(kind: PublishableKind, id: string | null) {
  const pid = usePropertyId();
  return useQuery({
    queryKey: [kind, pid, "item", id],
    queryFn: () => api.get<PublishableDTO<T>>(`${contentBase(pid, kind)}/${id}`),
    enabled: Boolean(id),
  });
}

export function useRevisions(base: string, enabled: boolean) {
  return useQuery({
    queryKey: ["revisions", base],
    queryFn: () => api.get<{ items: RevisionDTO[] }>(`${base}/revisions`),
    enabled,
  });
}

export type PublishAction = "publish" | "unpublish" | "discard" | "rollback";

const ACTION_TOAST: Record<PublishAction, string> = {
  publish: "Published — screens will update",
  unpublish: "Taken off screens",
  discard: "Changes discarded",
  rollback: "Rolled back — screens will update",
};

/** Save / publish / rollback mutations for one item (or the forex board when `itemBase` has no id). */
export function usePublishActions<T>(kind: string, itemBase: string) {
  const qc = useQueryClient();
  const pid = usePropertyId();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: [kind, pid] });
    void qc.invalidateQueries({ queryKey: ["revisions", itemBase] });
    void qc.invalidateQueries({ queryKey: ["dashboard", pid] });
  };
  return useMutation({
    mutationFn: ({ action, version }: { action: PublishAction; version?: number }) =>
      api.post<T>(`${itemBase}/${action}`, action === "rollback" ? { version } : {}),
    onSuccess: (_d, v) => {
      toast.success(ACTION_TOAST[v.action]);
      invalidate();
    },
  });
}
