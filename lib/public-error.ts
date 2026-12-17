import { ApiRequestError } from "@/lib/api-client";

/** Keep unexpected exceptions and third-party responses out of visible UI. */
export function publicErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiRequestError) return error.message;
  return fallback;
}
