"use client";

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  type PlaylistDraft,
  playlistDraftSchema,
  type PlaylistDraftInput,
  type PromotionDraft,
  type ScreenDTO,
  type SlideInput,
  type SlideTemplate,
  type VenueDTO,
  type ZoneDTO,
} from "@pulse/shared";
import { useQuery } from "@tanstack/react-query";
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BadgePercent,
  CalendarDays,
  Clock,
  Coins,
  GripVertical,
  Hand,
  Image as ImageIcon,
  Plus,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Controller, useFieldArray, type UseFormReturn } from "react-hook-form";
import { ContentList } from "@/components/content/content-list";
import { EditorSection, Field } from "@/components/content/field";
import { PublishBar } from "@/components/content/publish-bar";
import { useContentEditor } from "@/components/content/use-content-editor";
import { WindowEditor } from "@/components/content/window-editor";
import { MediaField } from "@/components/media/media-picker";
import { EmptyState, ErrorState, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { useContentList } from "@/lib/content-api";
import { useSession } from "@/lib/session-context";

const TEMPLATES: Record<SlideTemplate, { label: string; icon: typeof ImageIcon; hint: string }> = {
  media: { label: "Image / video", icon: ImageIcon, hint: "A full-screen picture or video" },
  promo: { label: "Promotion", icon: BadgePercent, hint: "One of your promotions" },
  events_board: { label: "Events board", icon: CalendarDays, hint: "Today's / upcoming events" },
  forex_board: { label: "Forex board", icon: Coins, hint: "Current buy/sell rates" },
  welcome: { label: "Welcome", icon: Hand, hint: "Branded welcome message" },
  clock: { label: "Clock", icon: Clock, hint: "Date and time" },
};

const newKey = () => `s${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;

function blankSlide(template: SlideTemplate): SlideInput {
  const base = {
    key: newKey(),
    durationSec: template === "events_board" || template === "forex_board" ? 15 : 10,
    transition: "fade" as const,
    window: null,
  };
  switch (template) {
    case "media":
      return { ...base, template, mediaId: "", options: { fit: "cover", playFull: true } };
    case "promo":
      return { ...base, template, promotionId: "", options: {} };
    case "events_board":
      return { ...base, template, options: { title: null, range: "today", venueId: null } };
    case "forex_board":
      return { ...base, template, options: { title: null } };
    case "welcome":
      return {
        ...base,
        template,
        options: { heading: "Welcome", subheading: null, backgroundMediaId: null },
      };
    case "clock":
      return { ...base, template, options: { showWeather: false } };
  }
}

function useZones() {
  const { property } = useSession();
  return useQuery({
    queryKey: ["zones", property?.id],
    queryFn: () =>
      api.get<{ items: ZoneDTO[] }>(`/api/properties/${property!.id}/zones`).then((r) => r.items),
    enabled: Boolean(property),
  });
}
function useScreens() {
  const { property } = useSession();
  return useQuery({
    queryKey: ["screens", property?.id],
    queryFn: () =>
      api
        .get<{ items: ScreenDTO[] }>(`/api/properties/${property!.id}/screens`)
        .then((r) => r.items),
    enabled: Boolean(property),
  });
}
function useVenues() {
  const { property } = useSession();
  return useQuery({
    queryKey: ["venues", property?.id],
    queryFn: () =>
      api.get<{ items: VenueDTO[] }>(`/api/properties/${property!.id}/venues`).then((r) => r.items),
    enabled: Boolean(property),
  });
}

function runtime(slides: { durationSec?: number }[]) {
  const s = slides.reduce((a, x) => a + (x.durationSec ?? 10), 0);
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
}

export function PlaylistsList() {
  const zones = useZones();
  const { property } = useSession();
  const target = (p: PlaylistDraft) =>
    p.assignments
      .map((a) =>
        a.targetType === "property"
          ? "Whole property"
          : a.targetType === "zone"
            ? (zones.data?.find((z) => z.id === a.targetId)?.name ?? "Zone")
            : "Screen",
      )
      .join(", ") || "Not assigned";
  return (
    <ContentList<PlaylistDraft>
      kind="playlists"
      title="Playlists"
      description={`What plays on screens at ${property?.name ?? "this property"}, in what order, and when.`}
      routeBase="/playlists"
      newLabel="New playlist"
      emptyHint="Build a playlist from your content, then assign it to zones."
      primary={(p) => p.draft.name}
      columns={[
        { header: "Slides", cell: (p) => `${p.draft.slides.length} · ${runtime(p.draft.slides)}` },
        { header: "Plays on", className: "hidden md:table-cell", cell: (p) => target(p.draft) },
      ]}
    />
  );
}

type PForm = UseFormReturn<PlaylistDraftInput, unknown, PlaylistDraft>;

function SlideCard({
  form,
  index,
  id,
  count,
  move,
  remove,
}: {
  form: PForm;
  index: number;
  id: string;
  count: number;
  move(from: number, to: number): void;
  remove(i: number): void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  const slide = form.watch(`slides.${index}`) as SlideInput;
  const disabled = form.formState.disabled;
  const promos = useContentList<PromotionDraft>("promotions");
  const venues = useVenues();
  const [showWindow, setShowWindow] = useState(Boolean(slide.window));
  const meta = TEMPLATES[slide.template];
  const err = (
    form.formState.errors.slides as Record<number, Record<string, { message?: string }>> | undefined
  )?.[index];
  const p = `slides.${index}` as const;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`rounded-lg border bg-card ${isDragging ? "z-10 shadow-lg ring-2 ring-primary" : ""}`}
    >
      <div className="flex items-center gap-2 border-b px-2 py-2">
        <button
          type="button"
          className="cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Drag to reorder slide ${index + 1}`}
          disabled={disabled}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4" />
        </button>
        <meta.icon className="h-4 w-4 text-primary" aria-hidden />
        <span className="text-sm font-medium">
          {index + 1}. {meta.label}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Move up"
            disabled={disabled || index === 0}
            onClick={() => move(index, index - 1)}
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Move down"
            disabled={disabled || index === count - 1}
            onClick={() => move(index, index + 1)}
          >
            <ArrowDown className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Remove slide"
            disabled={disabled}
            onClick={() => remove(index)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <div className="grid gap-4 p-3 md:grid-cols-[1fr_auto]">
        <div className="space-y-3">
          {slide.template === "media" && (
            <>
              <Controller
                control={form.control}
                name={`${p}.mediaId` as never}
                render={({ field }) => (
                  <MediaField
                    value={field.value as string}
                    onChange={(v) => field.onChange(v ?? "")}
                    disabled={disabled}
                    label="Choose image or video"
                  />
                )}
              />
              {err?.mediaId && <p className="text-xs text-destructive">Choose an image or video</p>}
              <div className="flex flex-wrap gap-4 text-sm">
                <Controller
                  control={form.control}
                  name={`${p}.options.fit` as never}
                  render={({ field }) => (
                    <label className="flex items-center gap-2">
                      <Switch
                        checked={field.value === "contain"}
                        disabled={disabled}
                        onCheckedChange={(c) => field.onChange(c ? "contain" : "cover")}
                      />
                      Show whole image (letterbox)
                    </label>
                  )}
                />
                <Controller
                  control={form.control}
                  name={`${p}.options.playFull` as never}
                  render={({ field }) => (
                    <label className="flex items-center gap-2">
                      <Switch
                        checked={Boolean(field.value)}
                        disabled={disabled}
                        onCheckedChange={field.onChange}
                      />
                      Videos play to the end
                    </label>
                  )}
                />
              </div>
            </>
          )}
          {slide.template === "promo" && (
            <Field
              id={`${p}-promo`}
              label="Promotion"
              hint="Only live promotions within their dates appear on screens."
              error={err?.promotionId ? { message: "Choose a promotion" } : undefined}
            >
              <Controller
                control={form.control}
                name={`${p}.promotionId` as never}
                render={({ field }) => (
                  <Select
                    value={(field.value as string) || undefined}
                    onValueChange={field.onChange}
                    disabled={disabled}
                  >
                    <SelectTrigger id={`${p}-promo`}>
                      <SelectValue placeholder="Choose a promotion" />
                    </SelectTrigger>
                    <SelectContent>
                      {promos.data?.items.map((pr) => (
                        <SelectItem key={pr.id} value={pr.id}>
                          {pr.draft.title} {pr.published ? "" : "(draft)"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
          )}
          {slide.template === "events_board" && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Field id={`${p}-title`} label="Heading">
                <Input
                  id={`${p}-title`}
                  placeholder="Today's events"
                  disabled={disabled}
                  {...form.register(`${p}.options.title` as never)}
                />
              </Field>
              <Field id={`${p}-range`} label="Show">
                <Controller
                  control={form.control}
                  name={`${p}.options.range` as never}
                  render={({ field }) => (
                    <Select
                      value={field.value as string}
                      onValueChange={field.onChange}
                      disabled={disabled}
                    >
                      <SelectTrigger id={`${p}-range`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="today">Today</SelectItem>
                        <SelectItem value="next7">Next 7 days</SelectItem>
                        <SelectItem value="upcoming">All upcoming</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field id={`${p}-venue`} label="Venue">
                <Controller
                  control={form.control}
                  name={`${p}.options.venueId` as never}
                  render={({ field }) => (
                    <Select
                      value={(field.value as string | null) ?? "all"}
                      onValueChange={(v) => field.onChange(v === "all" ? null : v)}
                      disabled={disabled}
                    >
                      <SelectTrigger id={`${p}-venue`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All venues</SelectItem>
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
            </div>
          )}
          {slide.template === "forex_board" && (
            <Field id={`${p}-title`} label="Heading">
              <Input
                id={`${p}-title`}
                placeholder="Exchange rates"
                disabled={disabled}
                {...form.register(`${p}.options.title` as never)}
              />
            </Field>
          )}
          {slide.template === "welcome" && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field id={`${p}-heading`} label="Heading">
                  <Input
                    id={`${p}-heading`}
                    disabled={disabled}
                    {...form.register(`${p}.options.heading` as never)}
                  />
                </Field>
                <Field id={`${p}-sub`} label="Subheading">
                  <Input
                    id={`${p}-sub`}
                    disabled={disabled}
                    {...form.register(`${p}.options.subheading` as never)}
                  />
                </Field>
              </div>
              <Controller
                control={form.control}
                name={`${p}.options.backgroundMediaId` as never}
                render={({ field }) => (
                  <MediaField
                    kind="image"
                    value={field.value as string | null}
                    onChange={field.onChange}
                    disabled={disabled}
                    label="Background image"
                  />
                )}
              />
            </>
          )}
          {slide.template === "clock" && (
            <Controller
              control={form.control}
              name={`${p}.options.showWeather` as never}
              render={({ field }) => (
                <label className="flex items-center gap-2 text-sm">
                  <Switch
                    checked={Boolean(field.value)}
                    disabled={disabled}
                    onCheckedChange={field.onChange}
                  />{" "}
                  Show weather (set the location in Settings)
                </label>
              )}
            />
          )}
          <div>
            <button
              type="button"
              className="text-xs font-medium text-primary underline-offset-4 hover:underline"
              onClick={() => setShowWindow((s) => !s)}
            >
              {slide.window
                ? "Scheduled — edit times"
                : showWindow
                  ? "Hide schedule"
                  : "Only show at certain times…"}
            </button>
            {(showWindow || slide.window) && (
              <div className="mt-2">
                <Controller
                  control={form.control}
                  name={`${p}.window` as never}
                  render={({ field }) => (
                    <WindowEditor
                      idPrefix={`${p}-w`}
                      value={field.value}
                      onChange={field.onChange}
                      disabled={disabled}
                    />
                  )}
                />
              </div>
            )}
          </div>
        </div>
        <div className="flex gap-3 md:w-40 md:flex-col">
          <Field id={`${p}-dur`} label="Seconds" error={err?.durationSec}>
            <Input
              id={`${p}-dur`}
              type="number"
              min={3}
              max={600}
              disabled={disabled}
              {...form.register(`${p}.durationSec`, { valueAsNumber: true })}
            />
          </Field>
          <Field id={`${p}-tr`} label="Transition">
            <Controller
              control={form.control}
              name={`${p}.transition`}
              render={({ field }) => (
                <Select
                  value={field.value ?? "fade"}
                  onValueChange={field.onChange}
                  disabled={disabled}
                >
                  <SelectTrigger id={`${p}-tr`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fade">Fade</SelectItem>
                    <SelectItem value="slide">Slide</SelectItem>
                    <SelectItem value="none">None</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
        </div>
      </div>
    </li>
  );
}

function Assignments({ form }: { form: PForm }) {
  const { property } = useSession();
  const zones = useZones();
  const screens = useScreens();
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "assignments" });
  const disabled = form.formState.disabled;
  const assignments = form.watch("assignments") ?? [];
  const has = (type: string, id: string) =>
    assignments.some((a) => a.targetType === type && a.targetId === id);
  const label = (type: string, id: string) =>
    type === "property"
      ? `Every screen at ${property?.name}`
      : type === "zone"
        ? `Zone: ${zones.data?.find((z) => z.id === id)?.name ?? "…"}`
        : `Screen: ${screens.data?.find((x) => x.id === id)?.name ?? "…"}`;

  return (
    <EditorSection title="Where it plays">
      <p className="text-sm text-muted-foreground">
        A screen plays the highest-priority playlist assigned to it (screen &gt; zone &gt; property
        when priorities tie). Individual screens can be targeted once they&apos;re paired.
      </p>
      {fields.length === 0 && (
        <p className="text-sm text-warning">Not assigned yet — it won&apos;t play anywhere.</p>
      )}
      <ul className="space-y-3">
        {fields.map((f, i) => (
          <li key={f.id} className="space-y-2 rounded-md border p-3">
            <div className="flex items-center gap-2">
              <span className="flex-1 text-sm font-medium">
                {label(assignments[i]?.targetType ?? "", assignments[i]?.targetId ?? "")}
              </span>
              <label className="flex items-center gap-1 text-xs text-muted-foreground">
                Priority
                <Input
                  type="number"
                  min={1}
                  max={10}
                  className="h-8 w-16"
                  disabled={disabled}
                  {...form.register(`assignments.${i}.priority`, { valueAsNumber: true })}
                />
              </label>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remove assignment"
                disabled={disabled}
                onClick={() => remove(i)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <Controller
              control={form.control}
              name={`assignments.${i}.window`}
              render={({ field }) => (
                <WindowEditor
                  idPrefix={`a${i}`}
                  value={field.value}
                  onChange={field.onChange}
                  disabled={disabled}
                />
              )}
            />
          </li>
        ))}
      </ul>
      {!disabled && property && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline">
              <Plus className="h-4 w-4" /> Assign
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem
              disabled={has("property", property.id)}
              onSelect={() =>
                append({ targetType: "property", targetId: property.id, priority: 1, window: null })
              }
            >
              Whole property
            </DropdownMenuItem>
            {zones.data?.map((z) => (
              <DropdownMenuItem
                key={z.id}
                disabled={has("zone", z.id)}
                onSelect={() =>
                  append({ targetType: "zone", targetId: z.id, priority: 1, window: null })
                }
              >
                Zone: {z.name}
              </DropdownMenuItem>
            ))}
            {screens.data?.map((x) => (
              <DropdownMenuItem
                key={x.id}
                disabled={has("screen", x.id)}
                onSelect={() =>
                  append({ targetType: "screen", targetId: x.id, priority: 1, window: null })
                }
              >
                Screen: {x.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </EditorSection>
  );
}

export function PlaylistEditor({ id }: { id: string }) {
  const { property } = useSession();
  const empty: PlaylistDraftInput = { name: "", slides: [], assignments: [] };
  const ed = useContentEditor({
    kind: "playlists",
    id,
    schema: playlistDraftSchema,
    empty,
    routeBase: "/playlists",
  });
  const form = ed.form as unknown as PForm;
  const slides = useFieldArray({ control: form.control, name: "slides" });
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const disabled = form.formState.disabled;
  const watched = form.watch("slides") ?? [];

  if (!property) return <EmptyState title="No property selected" />;
  if (ed.item.isError)
    return <ErrorState error={ed.item.error} onRetry={() => void ed.item.refetch()} />;
  if (!ed.isNew && ed.item.isPending) return <Skeleton className="h-96 w-full" />;

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = slides.fields.findIndex((f) => f.id === e.active.id);
    const to = slides.fields.findIndex((f) => f.id === e.over!.id);
    if (from >= 0 && to >= 0) slides.move(from, to);
  };

  return (
    <form onSubmit={(e) => void ed.save(e)} noValidate>
      <Link
        href="/playlists"
        className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Playlists
      </Link>
      <PageHeader
        title={ed.isNew ? "New playlist" : form.watch("name") || "Playlist"}
        description={`${watched.length} slides · ${runtime(watched)} per loop`}
        actions={
          !ed.isNew &&
          ed.item.data?.status !== "archived" && (
            <Button type="button" variant="ghost" onClick={() => ed.act("archive")}>
              <Archive className="h-4 w-4" /> Archive
            </Button>
          )
        }
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <EditorSection title="Playlist">
            <Field id="name" label="Name" error={form.formState.errors.name}>
              <Input id="name" placeholder="e.g. Lobby — daytime" {...form.register("name")} />
            </Field>
          </EditorSection>
          <EditorSection title="Slides">
            {slides.fields.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Add slides below. Drag the handle (or use the arrows) to reorder.
              </p>
            )}
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext
                items={slides.fields.map((f) => f.id)}
                strategy={verticalListSortingStrategy}
              >
                <ol className="space-y-3">
                  {slides.fields.map((f, i) => (
                    <SlideCard
                      key={f.id}
                      id={f.id}
                      form={form}
                      index={i}
                      count={slides.fields.length}
                      move={slides.move}
                      remove={slides.remove}
                    />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
            {!disabled && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(Object.keys(TEMPLATES) as SlideTemplate[]).map((t) => {
                  const T = TEMPLATES[t];
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => slides.append(blankSlide(t) as never)}
                      className="flex items-start gap-2 rounded-md border border-dashed p-3 text-left text-sm hover:border-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <T.icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                      <span>
                        <span className="block font-medium">+ {T.label}</span>
                        <span className="block text-xs text-muted-foreground">{T.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </EditorSection>
        </div>
        <Assignments form={form} />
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
