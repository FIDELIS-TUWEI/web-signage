import { maintenancePinSchema } from "@pulse/shared";
import { parseJson } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { maintenancePinStatus, setMaintenancePin } from "@/server/player/device-ops";

type P = { propertyId: string };

export const GET = route<P>(
  { permission: "screen:manage", propertyParam: "propertyId" },
  async (ctx) => json(await maintenancePinStatus(ctx)),
);

/** Set (or clear) the PIN that unlocks the on-screen maintenance menu. Never returned once set. */
export const PUT = route<P>(
  { permission: "screen:manage", propertyParam: "propertyId" },
  async (ctx) => {
    const { pin } = await parseJson(ctx.req, maintenancePinSchema);
    return json(await setMaintenancePin(ctx, pin));
  },
);
