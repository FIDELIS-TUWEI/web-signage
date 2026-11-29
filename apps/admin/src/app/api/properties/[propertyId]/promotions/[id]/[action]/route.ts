import { contentRoutes } from "@/server/content/routes";

/** GET revisions · POST publish | unpublish | discard | rollback */
export const { GET, POST } = contentRoutes("promotions").action;
