"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { PublishableDTO, PublishableKind } from "@pulse/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { type DefaultValues, type FieldValues, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { api } from "@/lib/api";
import { contentBase, type PublishAction, useContentItem, usePropertyId } from "@/lib/content-api";
import { useSession } from "@/lib/session-context";

/**
 * Form state + persistence for one draft/publish item. `id === "new"` creates
 * on first save and then navigates to the item's URL.
 */
export function useContentEditor<S extends z.ZodType<FieldValues, FieldValues>>(opts: {
  kind: PublishableKind;
  id: string;
  schema: S;
  empty: z.input<S>;
  routeBase: string;
}) {
  const { kind, id, schema, empty, routeBase } = opts;
  const isNew = id === "new";
  const pid = usePropertyId();
  const router = useRouter();
  const qc = useQueryClient();
  const { can } = useSession();
  const item = useContentItem<z.output<S>>(kind, isNew ? null : id);
  const base = contentBase(pid, kind);
  const itemBase = isNew ? null : `${base}/${id}`;

  const form = useForm<z.input<S>, unknown, z.output<S>>({
    resolver: zodResolver(schema as never) as never,
    defaultValues: empty as DefaultValues<z.input<S>>,
    disabled: !can("content:write") || item.data?.status === "archived",
  });

  // Load the server draft into the form (and after every save/publish).
  useEffect(() => {
    if (item.data) form.reset(item.data.draft as DefaultValues<z.input<S>>);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.data?.updatedAt]);

  // Warn before leaving with unsaved edits.
  const dirty = form.formState.isDirty;
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const setItem = (dto: PublishableDTO<z.output<S>>) => {
    qc.setQueryData([kind, pid, "item", dto.id], dto);
    void qc.invalidateQueries({ queryKey: [kind, pid, "list"] });
    void qc.invalidateQueries({ queryKey: ["dashboard", pid] });
  };

  const save = useMutation({
    mutationFn: (draft: z.output<S>) =>
      isNew
        ? api.post<PublishableDTO<z.output<S>>>(base, draft)
        : api.patch<PublishableDTO<z.output<S>>>(itemBase!, draft),
    onSuccess: (dto) => {
      setItem(dto);
      form.reset(dto.draft as DefaultValues<z.input<S>>);
      toast.success("Draft saved");
      if (isNew) router.replace(`${routeBase}/${dto.id}`);
    },
  });

  const act = useMutation({
    mutationFn: ({ action, version }: { action: PublishAction | "archive"; version?: number }) =>
      action === "archive"
        ? api.del<PublishableDTO<z.output<S>>>(itemBase!)
        : api.post<PublishableDTO<z.output<S>>>(
            `${itemBase}/${action}`,
            action === "rollback" ? { version } : {},
          ),
    onSuccess: (dto, { action }) => {
      setItem(dto);
      void qc.invalidateQueries({ queryKey: ["revisions", itemBase] });
      toast.success(
        {
          publish: "Published — screens will update",
          unpublish: "Taken off screens",
          discard: "Unpublished edits discarded",
          rollback: "Rolled back — screens will update",
          archive: "Archived",
        }[action],
      );
      if (action === "archive") router.push(routeBase);
    },
  });

  return {
    form,
    item,
    isNew,
    itemBase,
    dirty: isNew || dirty,
    save: form.handleSubmit((v) => save.mutate(v)),
    saving: save.isPending,
    act: (action: PublishAction | "archive", version?: number) => act.mutate({ action, version }),
    acting: act.isPending,
  };
}
