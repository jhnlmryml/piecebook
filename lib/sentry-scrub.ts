import type { ErrorEvent, StreamedSpanJSON } from "@sentry/core";

function redactPrivateText(value: string) {
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[redacted-email]")
    .replace(/\b(?:sk|rk|pk|acct|pi|cs|pm|whsec)_[A-Za-z0-9_]+\b/g, "[redacted-id]")
    .replace(/\b((?:access|refresh|client|api)[_-]?token|client[_-]?secret|password|authorization)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]");
}

export function scrubSentryEvent(event: ErrorEvent): ErrorEvent {
  if (event.request) {
    delete event.request.data;
    delete event.request.query_string;
    delete event.request.cookies;
    delete event.request.headers;
    delete event.request.env;

    if (event.request.url) {
      try {
        const url = new URL(event.request.url);
        event.request.url = `${url.origin}${url.pathname.replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, "/[id]")}`;
      } catch {
        event.request.url = event.request.url.split(/[?#]/, 1)[0];
      }
    }
  }

  event.user = undefined;
  if (event.message) event.message = redactPrivateText(event.message);
  if (event.logentry?.message) {
    event.logentry.message = redactPrivateText(event.logentry.message);
  }
  if (event.exception?.values) {
    for (const exception of event.exception.values) {
      if (exception.value) exception.value = redactPrivateText(exception.value);
    }
  }

  event.breadcrumbs = event.breadcrumbs?.map((breadcrumb) => ({
    ...breadcrumb,
    data: undefined,
    message: undefined,
  }));
  event.extra = undefined;
  return event;
}

const safeSpanAttributes = new Set([
  "http.request.method",
  "http.response.status_code",
  "http.route",
  "sentry.origin",
  "sentry.op",
  "server.port",
]);

export function scrubSentrySpan(span: StreamedSpanJSON): StreamedSpanJSON {
  span.name = span.name
    .split(/[?#]/, 1)[0]
    .replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, "/[id]")
    .replace(/\b(?:sk|rk|pk|acct|pi|cs|pm|whsec)_[A-Za-z0-9_]+\b/g, "[redacted]");
  span.attributes = Object.fromEntries(
    Object.entries(span.attributes).filter(([key]) => safeSpanAttributes.has(key)),
  );
  if (span.links) {
    span.links = span.links.map((link) => ({ ...link, attributes: {} }));
  }
  return span;
}
