import { cronRoute } from "@/server/http/cron-route";
import { runRetention } from "@/server/retention/retention";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Daily data-retention run (see `vercel.json` / docs/deployment.md for the schedule). */
export const GET = cronRoute(() => runRetention());
