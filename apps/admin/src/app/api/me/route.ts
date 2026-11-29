import { json, route } from "@/server/http/route";
import { getMe } from "@/server/services/account";

export const GET = route({}, async (ctx) => json(await getMe(ctx)));
