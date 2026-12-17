import "server-only";

function details(error: unknown): { name: string; message: string; stack?: string } {
  if (error instanceof Error) {
    return { name: error.name, message: error.message.slice(0, 4000), stack: error.stack?.slice(0, 8000) };
  }
  if (typeof error === "object" && error !== null) {
    try {
      return { name: "ServiceError", message: JSON.stringify(error).slice(0, 4000) };
    } catch {
      return { name: "ServiceError", message: "Unserializable service error" };
    }
  }
  return { name: "UnknownError", message: String(error).slice(0, 4000) };
}

/** Keep technical details in server logs, never in an API response. */
export function reportServerError(error: unknown, context: string): void {
  console.error(context, details(error));
}
