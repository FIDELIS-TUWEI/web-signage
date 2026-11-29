"use client";

import {
  type EventDraft,
  eventDraftSchema,
  type EventDraftInput,
  type VenueDTO,
} from "@pulse/shared";
import { useQuery } from "@tanstack/react-query";
import { Archive, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Controller } from "react-hook-form";
import { ContentList } from "@/components/content/content-list";
import { DateTimeField, useFormatInPropertyTz } from "@/components/content/datetime-field";
import { EditorSection, Field } from "@/components/content/field";
import { PublishBar } from "@/components/content/publish-bar";
import { useContentEditor } from "@/components/content/use-content-editor";
import { MediaField } from "@/components/media/media-picker";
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
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session-context";

function useVenues() {
  const { property } = useSession();
  return useQuery({
    queryKey: ["venues", property?.id],
    queryFn: () =>
      api.get<{ items: VenueDTO[] }>(`/api/properties/${property!.id}/venues`).then((r) => r.items),
    enabled: Boolean(property),
  });
}

export function EventsList() {
  const fmt = useFormatInPropertyTz();
  const venues = useVenues();
  const venueName = (id: string | null) => venues.data?.find((v) => v.id === id)?.name;
  return (
    <ContentList<EventDraft>
      kind="events"
      title="Events"
      description="Conferences, meetings and functions shown on the events board. They appear and disappear on their own schedule."
      routeBase="/events"
      newLabel="New event"
      emptyHint="Add your first event to show it on screens."
      primary={(e) => e.draft.title}
      columns={[
        { header: "When", cell: (e) => fmt(e.draft.startAt) },
        {
          header: "Venue",
          className: "hidden md:table-cell",
          cell: (e) => venueName(e.draft.venueId) ?? e.draft.venueText ?? "—",
        },
        { header: "Host", className: "hidden lg:table-cell", cell: (e) => e.draft.hostName ?? "—" },
      ]}
    />
  );
}

function nextHour(offsetHours: number) {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + offsetHours);
  return d.toISOString();
}

export function EventEditor({ id }: { id: string }) {
  const { property } = useSession();
  const venues = useVenues();
  const empty: EventDraftInput = {
    title: "",
    description: "",
    startAt: nextHour(1),
    endAt: nextHour(3),
    venueId: null,
    hostName: null,
  };
  const ed = useContentEditor({
    kind: "events",
    id,
    schema: eventDraftSchema,
    empty,
    routeBase: "/events",
  });
  const { form } = ed;
  const errors = form.formState.errors;

  if (!property) return <EmptyState title="No property selected" />;
  if (ed.item.isError)
    return <ErrorState error={ed.item.error} onRetry={() => void ed.item.refetch()} />;
  if (!ed.isNew && ed.item.isPending) return <Skeleton className="h-96 w-full" />;

  return (
    <form onSubmit={(e) => void ed.save(e)} noValidate>
      <Link
        href="/events"
        className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Events
      </Link>
      <PageHeader
        title={ed.isNew ? "New event" : form.watch("title") || "Event"}
        description={`Times are in ${property.timezone}.`}
        actions={
          !ed.isNew &&
          ed.item.data?.status !== "archived" && (
            <Button type="button" variant="ghost" onClick={() => ed.act("archive")}>
              <Archive className="h-4 w-4" /> Archive
            </Button>
          )
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <EditorSection title="Details">
            <Field id="title" label="Title" error={errors.title}>
              <Input id="title" {...form.register("title")} aria-invalid={Boolean(errors.title)} />
            </Field>
            <Field
              id="description"
              label="Description"
              hint="Short — it has to be readable from across the lobby."
              error={errors.description}
            >
              <Textarea id="description" rows={3} {...form.register("description")} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="startAt" label="Starts" error={errors.startAt}>
                <Controller
                  control={form.control}
                  name="startAt"
                  render={({ field }) => (
                    <DateTimeField
                      id="startAt"
                      value={field.value}
                      onChange={(v) => field.onChange(v ?? "")}
                      disabled={field.disabled}
                    />
                  )}
                />
              </Field>
              <Field id="endAt" label="Ends" error={errors.endAt}>
                <Controller
                  control={form.control}
                  name="endAt"
                  render={({ field }) => (
                    <DateTimeField
                      id="endAt"
                      value={field.value}
                      onChange={(v) => field.onChange(v ?? "")}
                      disabled={field.disabled}
                    />
                  )}
                />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="venueId" label="Venue" hint="Manage venues in Settings.">
                <Controller
                  control={form.control}
                  name="venueId"
                  render={({ field }) => (
                    <Select
                      value={field.value ?? "none"}
                      onValueChange={(v) => field.onChange(v === "none" ? null : v)}
                      disabled={field.disabled}
                    >
                      <SelectTrigger id="venueId">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No venue / custom</SelectItem>
                        {venues.data?.map((v) => (
                          <SelectItem key={v.id} value={v.id}>
                            {v.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field
                id="venueText"
                label="Custom location"
                hint="Used when no venue is chosen, e.g. 'Poolside'."
                error={errors.venueText}
              >
                <Input id="venueText" {...form.register("venueText")} />
              </Field>
            </div>
          </EditorSection>
          <EditorSection title="Visibility">
            <p className="text-sm text-muted-foreground">
              By default an event shows on the events board on its own day until it ends. Set these
              to show it earlier or hide it sooner.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="showFrom" label="Show from" error={errors.showFrom}>
                <Controller
                  control={form.control}
                  name="showFrom"
                  render={({ field }) => (
                    <DateTimeField
                      id="showFrom"
                      value={field.value}
                      onChange={field.onChange}
                      disabled={field.disabled}
                    />
                  )}
                />
              </Field>
              <Field id="showUntil" label="Show until" error={errors.showUntil}>
                <Controller
                  control={form.control}
                  name="showUntil"
                  render={({ field }) => (
                    <DateTimeField
                      id="showUntil"
                      value={field.value}
                      onChange={field.onChange}
                      disabled={field.disabled}
                    />
                  )}
                />
              </Field>
            </div>
          </EditorSection>
        </div>
        <div className="space-y-4">
          <EditorSection title="Host">
            <Field id="hostName" label="Host / company" error={errors.hostName}>
              <Input id="hostName" {...form.register("hostName")} />
            </Field>
            <Field id="hostLogo" label="Host logo">
              <Controller
                control={form.control}
                name="hostLogoMediaId"
                render={({ field }) => (
                  <MediaField
                    kind="image"
                    value={field.value}
                    onChange={field.onChange}
                    disabled={field.disabled}
                  />
                )}
              />
            </Field>
          </EditorSection>
          <EditorSection title="Artwork">
            <Controller
              control={form.control}
              name="imageMediaId"
              render={({ field }) => (
                <MediaField
                  kind="image"
                  value={field.value}
                  onChange={field.onChange}
                  disabled={field.disabled}
                />
              )}
            />
          </EditorSection>
        </div>
      </div>
      <PublishBar
        item={ed.item.data ?? null}
        itemBase={ed.itemBase}
        dirty={ed.dirty}
        saving={ed.saving}
        onSave={() => void ed.save()}
        onAction={ed.act}
        acting={ed.acting}
      />
    </form>
  );
}
