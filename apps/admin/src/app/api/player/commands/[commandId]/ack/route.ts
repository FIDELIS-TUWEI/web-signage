import { commandAckSchema } from "@pulse/shared";
import { NextResponse } from "next/server";
import { parseJson } from "@/server/http/request";
import { ackCommand } from "@/server/player/device-ops";
import { deviceRoute } from "@/server/player/device-route";

export const POST = deviceRoute(async ({ req, screen }) => {
  const commandId = new URL(req.url).pathname.split("/").at(-2) ?? "";
  await ackCommand(screen, commandId, await parseJson(req, commandAckSchema));
  return new NextResponse(null, { status: 204 });
});
