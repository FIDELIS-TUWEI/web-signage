import { json, route } from "@/server/http/route";
import { signOutOtherSessions } from "@/server/services/account";

/** Sign out every other device. */
export const DELETE = route({}, async (ctx) =>
  json({ signedOut: await signOutOtherSessions(ctx) }),
);
