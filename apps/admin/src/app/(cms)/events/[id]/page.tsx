import type { Metadata } from "next";
import { EventEditor } from "@/components/events/events";

export const metadata: Metadata = { title: "Events" };

/** "/events/new" creates; "/events/:id" edits. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EventEditor key={id} id={id} />;
}
