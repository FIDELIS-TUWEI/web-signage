import type { Metadata } from "next";
import { MediaLibrary } from "@/components/media/media-library";

export const metadata: Metadata = { title: "Media" };

export default function Page() {
  return <MediaLibrary />;
}
