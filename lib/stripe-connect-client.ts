export type SellerStripeStatus = "not_connected" | "incomplete" | "pending" | "restricted" | "connected" | "unavailable";

type SellerStripeStatusResponse = {
  status?: SellerStripeStatus;
  error?: { message?: string };
};

const sellerStatusCache = new Map<
  string,
  { expiresAt: number; promise: Promise<SellerStripeStatus> }
>();
const sellerStatusCacheDuration = 15_000;
const sellerStatusCacheLimit = 100;

export function clearSellerStripeStatus(profileId: string) {
  sellerStatusCache.delete(profileId);
}

export function getSellerStripeStatus(profileId: string): Promise<SellerStripeStatus> {
  const cached = sellerStatusCache.get(profileId);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;
  if (cached) sellerStatusCache.delete(profileId);

  const query = new URLSearchParams({ profileId });
  const promise = fetchWithTimeout(`/api/stripe/connect?${query.toString()}`, { cache: "no-store" })
    .then(async (response) => {
      const result = (await response.json()) as SellerStripeStatusResponse;
      if (!response.ok || !result.status) {
        throw new Error(result.error?.message ?? "Could not verify Stripe seller eligibility.");
      }
      return result.status;
    })
    .catch((error: unknown) => {
      if (sellerStatusCache.get(profileId)?.promise === promise) {
        sellerStatusCache.delete(profileId);
      }
      throw error;
    });

  sellerStatusCache.set(profileId, {
    expiresAt: Date.now() + sellerStatusCacheDuration,
    promise,
  });
  if (sellerStatusCache.size > sellerStatusCacheLimit) {
    const oldestKey = sellerStatusCache.keys().next().value;
    if (oldestKey) sellerStatusCache.delete(oldestKey);
  }
  return promise;
}
import { fetchWithTimeout } from "@/lib/api-client";
