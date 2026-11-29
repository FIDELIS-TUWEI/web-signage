import mongoose from "mongoose";
import { json, publicRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

/** Liveness + DB readiness for uptime monitors and the Lightsail container health check. */
export const GET = publicRoute(async () => {
  const up = mongoose.connection.readyState === 1;
  return json(
    { status: up ? "ok" : "degraded", db: up ? "up" : "down", time: new Date().toISOString() },
    { status: up ? 200 : 503 },
  );
});
