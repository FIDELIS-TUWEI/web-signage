"use client";

import type { TimeWindowInput } from "@pulse/shared";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { DateTimeField } from "./datetime-field";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Edits an optional schedule window (days, daily times, date range). `null` = always. */
export function WindowEditor({
  value,
  onChange,
  disabled,
  idPrefix,
}: {
  value: TimeWindowInput | null | undefined;
  onChange(v: TimeWindowInput | null): void;
  disabled?: boolean;
  idPrefix: string;
}) {
  const on = Boolean(value);
  const w = value ?? {};
  const set = (patch: Partial<TimeWindowInput>) => onChange({ days: [], ...w, ...patch });
  const days = w.days ?? [];

  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm">
        <Switch
          checked={on}
          disabled={disabled}
          onCheckedChange={(c) => onChange(c ? { days: [] } : null)}
        />
        {on ? "Only at certain times" : "Always"}
      </label>
      {on && (
        <div className="space-y-3 rounded-md border p-3">
          <div>
            <span className="mb-1 block text-xs font-medium text-muted-foreground">
              Days (none selected = every day)
            </span>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Days of week">
              {DAYS.map((d, i) => {
                const active = days.includes(i);
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    onClick={() =>
                      set({ days: active ? days.filter((x) => x !== i) : [...days, i].sort() })
                    }
                    className={cn(
                      "h-8 w-11 rounded-md border text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "hover:bg-accent",
                    )}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor={`${idPrefix}-start`} className="text-xs">
                From (time)
              </Label>
              <Input
                id={`${idPrefix}-start`}
                type="time"
                disabled={disabled}
                value={w.startTime ?? ""}
                onChange={(e) => set({ startTime: e.target.value || null })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${idPrefix}-end`} className="text-xs">
                Until (time)
              </Label>
              <Input
                id={`${idPrefix}-end`}
                type="time"
                disabled={disabled}
                value={w.endTime ?? ""}
                onChange={(e) => set({ endTime: e.target.value || null })}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor={`${idPrefix}-from`} className="text-xs">
                Start date (optional)
              </Label>
              <DateTimeField
                id={`${idPrefix}-from`}
                disabled={disabled}
                value={w.from as string | null}
                onChange={(v) => set({ from: v })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${idPrefix}-until`} className="text-xs">
                End date (optional)
              </Label>
              <DateTimeField
                id={`${idPrefix}-until`}
                disabled={disabled}
                value={w.until as string | null}
                onChange={(v) => set({ until: v })}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            An end time earlier than the start time runs past midnight (e.g. 22:00–02:00).
          </p>
        </div>
      )}
    </div>
  );
}
