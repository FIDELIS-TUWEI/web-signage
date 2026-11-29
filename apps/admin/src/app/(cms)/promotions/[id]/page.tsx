import type { Metadata } from "next";
import { PromotionEditor } from "@/components/promotions/promotions";

export const metadata: Metadata = { title: "Promotions" };

/** "/promotions/new" creates; "/promotions/:id" edits. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PromotionEditor key={id} id={id} />;
}
