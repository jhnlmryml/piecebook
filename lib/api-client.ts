export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

type ApiErrorResponse = {
  error?: {
    code?: string;
    message?: string;
  };
};

function safeApiMessage(status: number, code?: string): string {
  if (status >= 500) return "The service is temporarily unavailable. Please try again.";
  if (status === 404) return "This item is no longer available.";
  if (status === 403 || status === 401) return "You don't have access to this action.";
  if (status === 409) return "This item changed recently. Refresh and try again.";
  if (code === "VALIDATION_ERROR" || status === 422 || status === 400) return "Please check your information and try again.";
  return "The request could not be completed. Please try again.";
}

const pendingGetRequests = new Map<string, Promise<unknown>>();

export async function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  const onAbort = () => controller.abort();
  init?.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
    init?.signal?.removeEventListener("abort", onAbort);
  }
}

async function sendApiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetchWithTimeout(`/api/v1/${path.replace(/^\/+/, "")}`, {
      cache: "no-store",
      ...init,
    });
  } catch {
    throw new ApiRequestError("The service is temporarily unavailable. Please try again.", 503, "SERVICE_UNAVAILABLE");
  }

  if (response.status === 204) return undefined as T;

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new ApiRequestError(
      response.ok
        ? "The server returned an invalid response."
        : "The request could not be completed.",
      response.status,
    );
  }

  if (!response.ok) {
    const error =
      typeof result === "object" && result !== null
        ? (result as ApiErrorResponse)
        : {};
    const code = error.error?.code;
    const message = safeApiMessage(response.status, code);
    throw new ApiRequestError(message, response.status, code);
  }

  return result as T;
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const normalizedPath = `/api/v1/${path.replace(/^\/+/, "")}`;
  const method = (init?.method ?? "GET").toUpperCase();
  const canShareRequest = method === "GET" && !init?.signal && !init?.body;
  if (!canShareRequest) return sendApiRequest<T>(path, init);

  const pending = pendingGetRequests.get(normalizedPath);
  if (pending) return pending as Promise<T>;

  const request = sendApiRequest<T>(path, init).finally(() => {
    if (pendingGetRequests.get(normalizedPath) === request) {
      pendingGetRequests.delete(normalizedPath);
    }
  });
  pendingGetRequests.set(normalizedPath, request);
  return request;
}

export function apiRequestUnshared<T>(path: string, init?: RequestInit): Promise<T> {
  return sendApiRequest<T>(path, init);
}

export async function apiBlobRequest(path: string): Promise<Blob> {
  const response = await fetchWithTimeout(`/api/v1/${path.replace(/^\/+/, "")}`, {
    cache: "no-store",
  });
  if (!response.ok) {
    let code: string | undefined;
    try {
      const payload: unknown = await response.json();
      const error =
        typeof payload === "object" && payload !== null
          ? (payload as ApiErrorResponse)
          : {};
      code = error.error?.code;
    } catch {
      // The response body may not contain JSON.
    }
    throw new ApiRequestError(safeApiMessage(response.status, code), response.status, code);
  }
  return response.blob();
}

export function jsonRequest(method: "POST" | "PUT" | "PATCH" | "DELETE", body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}
