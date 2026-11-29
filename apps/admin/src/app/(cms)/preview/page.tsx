import type { Metadata } from "next";
import { Suspense } from "react";
import { PreviewPage } from "@/components/preview/preview-page";

export const metadata: Metadata = { title: "Live preview" };

export default function Page() {
  return (
    <Suspense>
      <PreviewPage />
    </Suspense>
  );
}
