import { contentRoutes } from "@/server/content/routes";

export const { GET, PATCH, DELETE } = contentRoutes("events").item;
