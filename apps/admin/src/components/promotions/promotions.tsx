"use client";

import {
  OUTLETS,
  type PromotionDraft,
  promotionDraftSchema,
  type PromotionDraftInput,
} from "@pulse/shared";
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
import { useSession } from "@/lib/session-context";

const OUTLET_LABEL: Record<(typeof OUTLETS)[number], string> = {
  restaurant: "Restaurant",
  bar: "Bar",
  spa: "Spa",
  pool: "Pool",
  rooms: "Rooms",
  conference: "Conference",
  other: "Other",
};

export function PromotionsList() {
  const fmt = useFormatInPropertyTz();
  const short: Intl.DateTimeFormatOptions = { dateStyle: "medium" };
  return (
    <ContentList<PromotionDraft>
      kind="promotions"
      title="Promotions"
      description="Discounts and offers for your outlets. They go on and off screens with their validity dates."
      routeBase="/promotions"
      newLabel="New promotion"
      emptyHint="Create a promotion, then add it to a playlist."
      primary={(p) => p.draft.title}
      columns={[
        { header: "Outlet", cell: (p) => OUTLET_LABEL[p.draft.outlet] },
        {
          header: "Valid",
          className: "hidden md:table-cell",
          cell: (p) =>
            `${p.draft.validFrom ? fmt(p.draft.validFrom, short) : "Now"} – ${p.draft.validTo ? fmt(p.draft.validTo, short) : "No end"}`,
        },
      ]}
    />
  );
}

export function PromotionEditor({ id }: { id: string }) {
  const { property } = useSession();
  const empty: PromotionDraftInput = {
    title: "",
    details: "",
    outlet: "restaurant",
    mediaId: null,
    validFrom: null,
    validTo: null,
  };
  const ed = useContentEditor({
    kind: "promotions",
    id,
    schema: promotionDraftSchema,
    empty,
    routeBase: "/promotions",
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
        href="/promotions"
        className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Promotions
      </Link>
      <PageHeader
        title={ed.isNew ? "New promotion" : form.watch("title") || "Promotion"}
        description={`Dates are in ${property.timezone}.`}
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
          <EditorSection title="Offer">
            <Field id="title" label="Headline" error={errors.title}>
              <Input
                id="title"
                placeholder="e.g. 20% off at the spa"
                {...form.register("title")}
                aria-invalid={Boolean(errors.title)}
              />
            </Field>
            <Field id="details" label="Details" error={errors.details}>
              <Textarea id="details" rows={3} {...form.register("details")} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="outlet" label="Outlet">
                <Controller
                  control={form.control}
                  name="outlet"
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                      disabled={field.disabled}
                    >
                      <SelectTrigger id="outlet">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {OUTLETS.map((o) => (
                          <SelectItem key={o} value={o}>
                            {OUTLET_LABEL[o]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field
                id="priceText"
                label="Price label"
                hint="Optional, e.g. 'KES 1,500' or '2 for 1'."
                error={errors.priceText}
              >
                <Input id="priceText" {...form.register("priceText")} />
              </Field>
            </div>
            <Field id="terms" label="Terms & conditions" error={errors.terms}>
              <Textarea id="terms" rows={2} {...form.register("terms")} />
            </Field>
          </EditorSection>
          <EditorSection title="Validity">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="validFrom"
                label="Valid from"
                hint="Leave empty to start as soon as it's published."
                error={errors.validFrom}
              >
                <Controller
                  control={form.control}
                  name="validFrom"
                  render={({ field }) => (
                    <DateTimeField
                      id="validFrom"
                      value={field.value}
                      onChange={field.onChange}
                      disabled={field.disabled}
                    />
                  )}
                />
              </Field>
              <Field
                id="validTo"
                label="Valid until"
                hint="It comes off screens automatically after this."
                error={errors.validTo}
              >
                <Controller
                  control={form.control}
                  name="validTo"
                  render={({ field }) => (
                    <DateTimeField
                      id="validTo"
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
        <EditorSection title="Image or video">
          <Controller
            control={form.control}
            name="mediaId"
            render={({ field }) => (
              <MediaField value={field.value} onChange={field.onChange} disabled={field.disabled} />
            )}
          />
        </EditorSection>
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
