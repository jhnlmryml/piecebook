import { toast as sonnerToast } from "sonner";

type ToastMethod = "success" | "error" | "warning" | "info";
type ToastMessage = Parameters<typeof sonnerToast.error>[0];
type ToastOptions = Parameters<typeof sonnerToast.error>[1];

const recentToasts = new Map<string, ReturnType<typeof setTimeout>>();
const duplicateWindowMs = 2500;

function notify(method: ToastMethod, message: ToastMessage, options?: ToastOptions) {
  if (typeof message !== "string") return sonnerToast[method](message, options);

  const id = options?.id ?? `${method}:${message}`;
  const key = String(id);
  if (recentToasts.has(key)) return key;

  const timeout = setTimeout(() => recentToasts.delete(key), duplicateWindowMs);
  recentToasts.set(key, timeout);
  return sonnerToast[method](message, { ...options, id });
}

export const toast = {
  success: (message: ToastMessage, options?: ToastOptions) => notify("success", message, options),
  error: (message: ToastMessage, options?: ToastOptions) => notify("error", message, options),
  warning: (message: ToastMessage, options?: ToastOptions) => notify("warning", message, options),
  info: (message: ToastMessage, options?: ToastOptions) => notify("info", message, options),
  message: sonnerToast.message,
  loading: sonnerToast.loading,
  dismiss: sonnerToast.dismiss,
};
