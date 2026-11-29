import type { Metadata } from "next";
import { ForexBoardEditor } from "@/components/forex/forex-board";

export const metadata: Metadata = { title: "Forex" };

export default function Page() {
  return <ForexBoardEditor />;
}
