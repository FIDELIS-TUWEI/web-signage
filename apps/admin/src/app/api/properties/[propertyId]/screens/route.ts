import { json, route } from "@/server/http/route";
import { listScreens } from "@/server/player/screens";

export const GET = route<{ propertyId: string }>(
  { permission: "screen:read", propertyParam: "propertyId" },
  async (ctx) => json({ items: await listScreens(ctx) }),
);
