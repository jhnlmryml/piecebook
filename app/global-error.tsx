"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif" }}>
        <main
          role="alert"
          style={{
            minHeight: "100dvh",
            display: "grid",
            placeItems: "center",
            padding: "2rem 1rem",
            background: "#f8fafc",
            color: "#0f172a",
            textAlign: "center",
          }}
        >
          <section style={{ maxWidth: 420 }}>
            <h1>Something went wrong</h1>
            <p>The page could not be displayed. Try again, or return later.</p>
            <button
              type="button"
              onClick={reset}
              style={{ cursor: "pointer", padding: "0.65rem 1rem" }}
            >
              Try again
            </button>
          </section>
        </main>
      </body>
    </html>
  );
}
