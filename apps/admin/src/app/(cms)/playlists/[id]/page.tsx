import type { Metadata } from "next";
import { PlaylistEditor } from "@/components/playlists/playlists";

export const metadata: Metadata = { title: "Playlists" };

/** "/playlists/new" creates; "/playlists/:id" edits. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PlaylistEditor key={id} id={id} />;
}
