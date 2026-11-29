import type { Metadata } from "next";
import { PromotionsList } from "@/components/promotions/promotions";

export const metadata: Metadata = { title: "Promotions" };

export default function Page() {
  return <PromotionsList />;
}
