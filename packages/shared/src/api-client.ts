import type { ApiErrorBody } from "./schemas/common";

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export interface ApiClientOptions {
  /** Absolute origin (player) or "" for same-origin requests (admin UI). */
  baseUrl: string;
  /** Returns the bearer token (device token for the player); omit for cookie auth. */
  getToken?: () => string | null | Promise<string | null>;
  fetchImpl?: typeof fetch;
  defaultHeaders?: Record<string, string>;
}

export type QueryParams = Record<string, string | number | boolean | undefined | null>;

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: QueryParams;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

function buildQuery(query: QueryParams | undefined): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

/** Minimal typed fetch wrapper shared by the admin UI and the player. */
export function createApiClient(opts: ApiClientOptions) {
  const doFetch = opts.fetchImpl ?? fetch;
  const base = opts.baseUrl.replace(/\/$/, "");

  async function request<T>(path: string, ro: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...opts.defaultHeaders,
      ...ro.headers,
    };
    if (ro.body !== undefined) headers["Content-Type"] = "application/json";
    const token = await opts.getToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await doFetch(base + path + buildQuery(ro.query), {
      method: ro.method ?? "GET",
      headers,
      body: ro.body === undefined ? undefined : JSON.stringify(ro.body),
      signal: ro.signal,
      credentials: "same-origin",
    });

    if (res.status === 204) return undefined as T;
    const text = await res.text();
    let json: unknown;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined;
    }
    if (!res.ok) {
      const err = (json as ApiErrorBody | undefined)?.error;
      throw new ApiClientError(
        res.status,
        err?.code ?? "http_error",
        err?.message ?? (res.statusText || "Request failed"),
        err?.details,
      );
    }
    return json as T;
  }

  return {
    request,
    get: <T>(path: string, query?: QueryParams) => request<T>(path, { query }),
    post: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body }),
    patch: <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body }),
    put: <T>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body }),
    del: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
