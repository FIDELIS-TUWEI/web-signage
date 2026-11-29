import { getDashboard } from "@/server/content/dashboard";
import { json, route } from "@/server/http/route";

export const GET = route<{ propertyId: string }>(
  { permission: "dashboard:view", propertyParam: "propertyId" },
  async (ctx) => json(await getDashboard(ctx)),
);
