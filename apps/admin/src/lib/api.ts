import { createApiClient } from "@pulse/shared/api-client";

/** Browser API client: same-origin, cookie-authenticated. */
export const api = createApiClient({ baseUrl: "" });
