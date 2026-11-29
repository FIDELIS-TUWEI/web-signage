import type { Metadata } from "next";
import { PlaylistsList } from "@/components/playlists/playlists";

export const metadata: Metadata = { title: "Playlists" };

export default function Page() {
  return <PlaylistsList />;
}
