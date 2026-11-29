"use client";

import { utcToZonedLocal, zonedLocalToUtc } from "@pulse/shared";
import { Input } from "@/components/ui/input";
import { useSession } from "@/lib/session-context";

/**
 * Date-time picker that always works in the *property's* timezone (not the
 * browser's), storing an ISO instant. Avoids off-by-hours bugs when someone
 * edits from a laptop set to another timezone.
 */
export function DateTimeField({
  value,
  onChange,
  id,
  disabled,
  "aria-invalid": invalid,
}: {
  value: string | null | undefined;
  onChange(iso: string | null): void;
  id?: string;
  disabled?: boolean;
  "aria-invalid"?: boolean;
}) {
  const { property } = useSession();
  const tz = property?.timezone ?? "Africa/Nairobi";
  return (
    <Input
      id={id}
      type="datetime-local"
      disabled={disabled}
      aria-invalid={invalid}
      value={value ? utcToZonedLocal(value, tz) : ""}
      onChange={(e) =>
        onChange(e.target.value ? zonedLocalToUtc(e.target.value, tz).toISOString() : null)
      }
    />
  );
}

export function useFormatInPropertyTz() {
  const { property } = useSession();
  const tz = property?.timezone ?? "Africa/Nairobi";
  return (
    iso: string | null | undefined,
    opts: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" },
  ) =>
    iso ? new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: tz }).format(new Date(iso)) : "—";
}
