"use client";

import {
  FOREX_CURRENCIES,
  type ForexBoardDTO,
  type ForexCurrency,
  forexDraftSchema,
} from "@pulse/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { AlertTriangle, Loader2, Plus, Send, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PublishBar } from "@/components/content/publish-bar";
import { EmptyState, ErrorState, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { usePublishActions } from "@/lib/content-api";
import { useSession } from "@/lib/session-context";

const NAMES: Record<ForexCurrency, string> = {
  USD: "US Dollar",
  EUR: "Euro",
  GBP: "British Pound",
  AED: "UAE Dirham",
  CHF: "Swiss Franc",
  JPY: "Japanese Yen",
  CNY: "Chinese Yuan",
  INR: "Indian Rupee",
  ZAR: "South African Rand",
  CAD: "Canadian Dollar",
  AUD: "Australian Dollar",
  TZS: "Tanzanian Shilling",
  UGX: "Ugandan Shilling",
  RWF: "Rwandan Franc",
};

interface Row {
  code: ForexCurrency;
  buy: string;
  sell: string;
}

const toRows = (b: ForexBoardDTO) =>
  b.draft.rates.map((r) => ({ code: r.code, buy: String(r.buy), sell: String(r.sell) }));

export function ForexBoardEditor() {
  const { property } = useSession();
  const pid = property?.id;
  const board = useQuery({
    queryKey: ["forex", pid],
    queryFn: () => api.get<ForexBoardDTO>(`/api/properties/${pid}/forex`),
    enabled: Boolean(pid),
  });
  if (!property) return <EmptyState title="No property selected" />;
  if (board.isError) return <ErrorState error={board.error} onRetry={() => void board.refetch()} />;
  if (board.isPending) return <Skeleton className="h-96 w-full" />;
  // Re-mount the form whenever the server copy changes so local edits reset cleanly.
  return <ForexForm key={board.data.updatedAt} board={board.data} propertyId={property.id} />;
}

function ForexForm({ board: b, propertyId: pid }: { board: ForexBoardDTO; propertyId: string }) {
  const { can } = useSession();
  const qc = useQueryClient();
  const base = `/api/properties/${pid}/forex`;
  const [rows, setRows] = useState<Row[]>(() => toRows(b));
  const [note, setNote] = useState(b.draft.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState<ForexCurrency | "">("");

  const dirty = useMemo(
    () => JSON.stringify(rows) !== JSON.stringify(toRows(b)) || note !== (b.draft.note ?? ""),
    [rows, note, b],
  );

  const save = useMutation({
    mutationFn: (publish: boolean) => {
      const draft = {
        rates: rows.map((r) => ({ code: r.code, buy: Number(r.buy), sell: Number(r.sell) })),
        note: note || null,
      };
      const parsed = forexDraftSchema.safeParse(draft);
      if (!parsed.success) {
        const errs: Record<string, string> = {};
        for (const i of parsed.error.issues) errs[i.path.join(".")] = i.message;
        setErrors(errs);
        throw new Error("Check the highlighted rates");
      }
      setErrors({});
      return api.put<ForexBoardDTO>(base, { ...parsed.data, publish });
    },
    onSuccess: (next, publish) => {
      qc.setQueryData(["forex", pid], next);
      void qc.invalidateQueries({ queryKey: ["dashboard", pid] });
      void qc.invalidateQueries({ queryKey: ["revisions", base] });
      toast.success(publish ? "Rates published — screens will update" : "Draft saved");
    },
  });
  const actions = usePublishActions<ForexBoardDTO>("forex", base);

  const editable = can("content:write");
  const unused = FOREX_CURRENCIES.filter((c) => !rows.some((r) => r.code === c));
  const update = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <>
      <PageHeader
        title="Forex rates"
        description="Buy and sell rates against the Kenyan Shilling (KES), as set by the hotel."
        actions={
          editable &&
          can("content:publish") && (
            <Button
              onClick={() => save.mutate(true)}
              disabled={save.isPending || rows.length === 0}
            >
              {save.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}{" "}
              Save &amp; publish
            </Button>
          )
        }
      />

      {b.isStale && (
        <div
          role="status"
          className="mb-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <span>
            {b.publishedAt
              ? `Rates on screens were last updated ${formatDistanceToNow(new Date(b.publishedAt), { addSuffix: true })} — older than ${b.staleAfterHours} hours.`
              : "No rates have been published yet."}{" "}
            Update and publish today&apos;s rates.
          </span>
        </div>
      )}

      <div className="rounded-lg border bg-card">
        <div className="grid grid-cols-[1fr_6.5rem_6.5rem_2.5rem] gap-2 border-b px-3 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground sm:grid-cols-[1fr_9rem_9rem_2.5rem]">
          <span>Currency</span>
          <span>We buy</span>
          <span>We sell</span>
          <span className="sr-only">Remove</span>
        </div>
        {rows.length === 0 && (
          <p className="p-6 text-center text-sm text-muted-foreground">
            No currencies yet. Add one below.
          </p>
        )}
        <ul className="divide-y">
          {rows.map((r, i) => (
            <li
              key={r.code}
              className="grid grid-cols-[1fr_6.5rem_6.5rem_2.5rem] items-start gap-2 px-3 py-2 sm:grid-cols-[1fr_9rem_9rem_2.5rem]"
            >
              <div className="pt-2">
                <div className="font-semibold">{r.code}</div>
                <div className="hidden text-xs text-muted-foreground sm:block">{NAMES[r.code]}</div>
              </div>
              {(["buy", "sell"] as const).map((side) => {
                const err = errors[`rates.${i}.${side}`];
                return (
                  <div key={side}>
                    <Input
                      inputMode="decimal"
                      aria-label={`${r.code} ${side} rate`}
                      aria-invalid={Boolean(err)}
                      className="h-11 text-base tabular-nums"
                      value={r[side]}
                      disabled={!editable}
                      onChange={(e) => update(i, { [side]: e.target.value.replace(/[^\d.]/g, "") })}
                    />
                    {err && <p className="mt-1 text-xs text-destructive">{err}</p>}
                  </div>
                );
              })}
              {editable && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="mt-1"
                  aria-label={`Remove ${r.code}`}
                  onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
        {editable && unused.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t p-3">
            <Select value={adding} onValueChange={(v) => setAdding(v as ForexCurrency)}>
              <SelectTrigger className="w-56" aria-label="Currency to add">
                <SelectValue placeholder="Add a currency" />
              </SelectTrigger>
              <SelectContent>
                {unused.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c} — {NAMES[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              disabled={!adding}
              onClick={() => {
                if (!adding) return;
                setRows((rs) => [...rs, { code: adding, buy: "", sell: "" }]);
                setAdding("");
              }}
            >
              <Plus className="h-4 w-4" /> Add
            </Button>
          </div>
        )}
      </div>

      <div className="mt-4 max-w-xl space-y-1.5">
        <label htmlFor="fx-note" className="text-sm font-medium">
          Note on screen (optional)
        </label>
        <Input
          id="fx-note"
          value={note}
          maxLength={200}
          disabled={!editable}
          placeholder="e.g. Rates for guests only"
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      <PublishBar
        item={b}
        itemBase={base}
        dirty={dirty}
        saving={save.isPending}
        onSave={() => save.mutate(false)}
        onAction={(action, version) => actions.mutate({ action, version })}
        acting={actions.isPending}
      />
    </>
  );
}
