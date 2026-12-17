import { publicErrorMessage } from "@/lib/public-error";
import type { MarketplaceMessageListing } from "@/lib/messaging-events";
import { getSupabaseClient } from "@/lib/supabase";
import type { Json, Tables } from "@/types/supabase";
import { apiRequest, ApiRequestError, fetchWithTimeout, jsonRequest } from "@/lib/api-client";
import {
  MARKETPLACE_IMAGE_BUCKET,
  marketplaceCategories,
  marketplaceListingCreateSchema,
  marketplaceListingUpdateSchema,
  type Category,
  type ListingStatus,
} from "@/lib/marketplace-validation";

export {
  categoryDetailFields,
  marketplaceCategories,
  marketplaceConditions,
  marketplaceListingCreateFormSchema,
  marketplaceListingUpdateFormSchema,
  MARKETPLACE_IMAGE_BUCKET,
} from "@/lib/marketplace-validation";
export type { Category, ListingStatus } from "@/lib/marketplace-validation";

export type Listing = {
  id: string;
  sellerId?: string | null;
  title: string;
  price: number;
  previousPrice?: number;
  location: string;
  category: Category;
  image: string;
  photos: string[];
  sellerImage?: string | null;
  quantity: number;
  condition: string;
  status: ListingStatus;
  color?: string;
  material?: string;
  seller: string;
  description: string;
  listed: string;
  createdAt: string;
  isSponsored?: boolean;
  categoryDetails?: Record<string, string>;
};

export const formatPrice = (price: number) =>
  price === 0 ? "Free" : `$${price.toLocaleString("en-US")}`;

export const isOwnMarketplaceListing = (
  listing: Pick<Listing, "seller" | "sellerId">,
  currentUserId?: string | null,
) => listing.seller === "You" || Boolean(
  currentUserId && listing.sellerId === currentUserId,
);

export type MarketplaceListingsSnapshot = {
  status: "loading" | "ready" | "error";
  listings: Listing[];
  error: string | null;
};

export type MarketplaceListingSnapshot = {
  status: "loading" | "ready" | "not-found" | "error";
  listing: Listing | null;
  error?: string;
};

export type MarketplaceListingRow = Tables<"marketplace_listing">;

const emptyListings: Listing[] = [];
const serverListingsSnapshot: MarketplaceListingsSnapshot = {
  status: "loading",
  listings: emptyListings,
  error: null,
};
const serverListingSnapshot: MarketplaceListingSnapshot = {
  status: "loading",
  listing: null,
};
let listingsSnapshot = serverListingsSnapshot;
let loadPromise: Promise<void> | null = null;
const listeners = new Set<() => void>();
const listingSnapshotCache = new Map<string, MarketplaceListingSnapshot>();

function notifyListingListeners() {
  listeners.forEach((listener) => listener());
}
function setListingsSnapshot(nextSnapshot: MarketplaceListingsSnapshot) {
  listingsSnapshot = nextSnapshot;
  listingSnapshotCache.clear();
  notifyListingListeners();
}

function getRelativeListedLabel(createdAt: string) {
  const timestamp = new Date(createdAt).getTime();
  if (!Number.isFinite(timestamp)) return "Recently listed";

  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  if (minutes < 1) return "Just listed";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;

  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

export function parseCategoryDetails(value: Json): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}

function parseListingStatus(value: string): ListingStatus {
  return value === "pending" || value === "sold" ? value : "available";
}

export function mapMarketplaceListing(row: MarketplaceListingRow): Listing {
  const photos = row.photos ?? [];
  const createdAt = row.created_at;
  const category = marketplaceCategories.includes(row.category as Category)
    ? row.category as Category
    : "Classifieds";

  return {
    id: row.id,
    sellerId: row.seller_id,
    title: row.title,
    price: Number(row.price),
    previousPrice: row.previous_price == null ? undefined : Number(row.previous_price),
    location: row.location,
    category,
    image: photos[0] ?? "",
    photos,
    quantity: row.quantity,
    condition: row.condition,
    status: parseListingStatus(row.status),
    color: row.color ?? undefined,
    material: row.material ?? undefined,
    seller: row.seller_name,
    description: row.description,
    listed: getRelativeListedLabel(createdAt),
    createdAt,
    categoryDetails: parseCategoryDetails(row.category_details),
  };
}

export function getMarketplaceListingsSnapshot() {
  return listingsSnapshot;
}

export function getServerMarketplaceListingsSnapshot() {
  return serverListingsSnapshot;
}

export function getServerMarketplaceListingSnapshot() {
  return serverListingSnapshot;
}

export function getMarketplaceListingSnapshot(listingId: string): MarketplaceListingSnapshot {
  if (listingsSnapshot.status === "loading") return serverListingSnapshot;
  if (listingSnapshotCache.has(listingId)) return listingSnapshotCache.get(listingId)!;

  const snapshot: MarketplaceListingSnapshot = listingsSnapshot.status === "error"
    ? { status: "error", listing: null, error: listingsSnapshot.error ?? "Could not load listings." }
    : {
        status: listingsSnapshot.listings.some((listing) => listing.id === listingId) ? "ready" : "not-found",
        listing: listingsSnapshot.listings.find((listing) => listing.id === listingId) ?? null,
      };
  listingSnapshotCache.set(listingId, snapshot);
  return snapshot;
}

export async function getMarketplaceMessageListing(
  listingId: string,
): Promise<MarketplaceMessageListing | null> {
  const listings = await getMarketplaceMessageListings([listingId]);
  return listings[listingId] ?? null;
}

export async function getMarketplaceMessageListings(
  listingIds: readonly string[],
): Promise<Record<string, MarketplaceMessageListing | null>> {
  const ids = [...new Set(listingIds)];
  if (ids.length === 0) return {};

  const batches: string[][] = [];
  for (let index = 0; index < ids.length; index += 100) {
    batches.push(ids.slice(index, index + 100));
  }

  const results = await Promise.all(batches.map((batch) =>
    apiRequest<Record<string, MarketplaceMessageListing>>(
      `marketplace/listing-message-cards?ids=${encodeURIComponent(batch.join(","))}`,
    ),
  ));
  const loadedListings = Object.assign({}, ...results);
  return Object.fromEntries(ids.map((id) => [id, loadedListings[id] ?? null]));
}

export async function refreshMarketplaceListings() {
  if (loadPromise) return loadPromise;

  if (listingsSnapshot.status !== "loading") {
    listingsSnapshot = { ...listingsSnapshot, status: "loading", error: null };
    listingSnapshotCache.clear();
    notifyListingListeners();
  }

  loadPromise = (async () => {
    const rows = await apiRequest<MarketplaceListingRow[]>("marketplace/listings");
    setListingsSnapshot({
      status: "ready",
      listings: rows.map(mapMarketplaceListing),
      error: null,
    });
  })()
    .catch((error: unknown) => {
      setListingsSnapshot({
        status: "error",
        listings: emptyListings,
        error: publicErrorMessage(error, "Could not load Marketplace listings."),
      });
    })
    .finally(() => {
      loadPromise = null;
    });

  return loadPromise;
}

export function subscribeToMarketplaceListings(listener: () => void) {
  listeners.add(listener);
  if (listingsSnapshot.status === "loading") void refreshMarketplaceListings();

  return () => {
    listeners.delete(listener);
  };
}

export type CreateMarketplaceListingInput = {
  sellerId: string;
  sellerName: string;
  sellerEmail?: string;
  title: string;
  price: number;
  quantity: number;
  location: string;
  category: Category;
  condition: string;
  description: string;
  categoryDetails: Record<string, string>;
  photoFiles: File[];
};

export type UpdateMarketplaceListingInput = {
  id: string;
  sellerId: string;
  title: string;
  price: number;
  quantity: number;
  location: string;
  category: Category;
  condition: string;
  description: string;
  status: ListingStatus;
  categoryDetails: Record<string, string>;
};

export async function updateMarketplaceListing(input: UpdateMarketplaceListingInput) {
  const validation = marketplaceListingUpdateSchema.safeParse(input);
  if (!validation.success) {
    throw new Error(
      validation.error.issues[0]?.message ?? "Listing details are invalid.",
    );
  }
  const validatedInput = validation.data;
  const row = await apiRequest<MarketplaceListingRow>(
    `marketplace/listings/${encodeURIComponent(validatedInput.id)}`,
    jsonRequest("PATCH", validatedInput),
  );
  const listing = mapMarketplaceListing(row);
  const currentListings = listingsSnapshot.status === "ready" ? listingsSnapshot.listings : [];
  setListingsSnapshot({
    status: "ready",
    listings: currentListings.map((item) => item.id === listing.id ? listing : item),
    error: null,
  });
  return listing;
}

export async function deleteMarketplaceListing(listing: Listing, sellerId: string) {
  const result = await apiRequest<{ cleanupWarning: string | null }>(
    `marketplace/listings/${encodeURIComponent(listing.id)}?sellerId=${encodeURIComponent(sellerId)}`,
    { method: "DELETE" },
  );
  const currentListings = listingsSnapshot.status === "ready" ? listingsSnapshot.listings : [];
  setListingsSnapshot({
    status: "ready",
    listings: currentListings.filter((item) => item.id !== listing.id),
    error: null,
  });

  return result.cleanupWarning;
}

export async function createMarketplaceListing(input: CreateMarketplaceListingInput) {
  const validation = marketplaceListingCreateSchema.safeParse(input);
  if (!validation.success) {
    throw new Error(
      validation.error.issues[0]?.message ?? "Listing details are invalid.",
    );
  }
  const validatedInput: CreateMarketplaceListingInput = {
    ...validation.data,
    photoFiles: input.photoFiles,
  };
  const { photoFiles, ...listingInput } = validatedInput;
  const bucket = getSupabaseClient().storage.from(MARKETPLACE_IMAGE_BUCKET);
  const uploadedPaths: string[] = [];
  let listingRequestStarted = false;

  try {
    const photos: string[] = [];
    for (let start = 0; start < photoFiles.length; start += 3) {
      const batch = await Promise.allSettled(
        photoFiles.slice(start, start + 3).map(async (photo, batchIndex) => {
          const index = start + batchIndex;
          const extension =
            photo.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "img";
          const path = `${validatedInput.sellerId}/${crypto.randomUUID()}-${index + 1}.${extension}`;
          const { error } = await bucket.upload(path, photo, {
            contentType: photo.type,
            upsert: false,
          });
          if (error) throw new Error(`Could not upload ${photo.name}: ${error.message}`);
          return { path, url: bucket.getPublicUrl(path).data.publicUrl };
        }),
      );

      for (const result of batch) {
        if (result.status === "fulfilled") uploadedPaths.push(result.value.path);
      }
      const failedUpload = batch.find((result) => result.status === "rejected");
      if (failedUpload?.status === "rejected") {
        throw failedUpload.reason instanceof Error
          ? failedUpload.reason
          : new Error("Could not upload listing photos.");
      }
      photos.push(...batch.map((result) => {
        if (result.status !== "fulfilled") {
          throw new Error("Could not upload listing photos.");
        }
        return result.value.url;
      }));
    }

    listingRequestStarted = true;
    const row = await apiRequest<MarketplaceListingRow>(
      "marketplace/listings",
      jsonRequest("POST", { ...listingInput, photos }),
    );
    const listing = mapMarketplaceListing(row);
    const currentListings = listingsSnapshot.status === "ready" ? listingsSnapshot.listings : [];
    setListingsSnapshot({
      status: "ready",
      listings: [listing, ...currentListings.filter((item) => item.id !== listing.id)],
      error: null,
    });
    return listing;
  } catch (error) {
    if (uploadedPaths.length > 0 && (!listingRequestStarted || error instanceof ApiRequestError)) {
      try {
        const { error: cleanupError } = await bucket.remove(uploadedPaths);
        if (cleanupError) {
          console.error("Could not roll back listing photo uploads:", cleanupError.message);
        }
      } catch (cleanupError) {
        console.error(
          "Could not roll back listing photo uploads:",
          publicErrorMessage(cleanupError, "Unknown storage error."),
        );
      }
    }
    throw error;
  }
}

export async function getMarketplaceListingEngagementArchive(sourceListingId: string): Promise<{
  likes: MarketplaceListingLikeArchive[];
  comments: MarketplaceListingCommentArchive[];
}> {
  return apiRequest(
    `marketplace/listings/${encodeURIComponent(sourceListingId)}/engagement/archive`,
  );
}

export async function getMarketplaceOrderRecord(orderId: string, profileId: string): Promise<MarketplaceOrder | null> {
  try {
    const query = new URLSearchParams({ profileId });
    return await apiRequest<MarketplaceOrder>(
      `marketplace/orders/${encodeURIComponent(orderId)}?${query.toString()}`,
    );
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) return null;
    throw error;
  }
}

export type MarketplaceOrder = Tables<"marketplace_orders">;
export type MarketplacePublicOrderSnapshot = Pick<
  MarketplaceOrder,
  | "id"
  | "listing_id"
  | "source_listing_id"
  | "seller_name"
  | "seller_image"
  | "listing_title"
  | "listing_previous_price"
  | "listing_category"
  | "listing_condition"
  | "listing_description"
  | "listing_location"
  | "listing_photos"
  | "listing_category_details"
  | "listing_color"
  | "listing_material"
  | "unit_price"
  | "created_at"
>;

export async function getPublicMarketplaceOrderRecord(orderId: string): Promise<MarketplacePublicOrderSnapshot | null> {
  try {
    return await apiRequest<MarketplacePublicOrderSnapshot>(
      `marketplace/orders/${encodeURIComponent(orderId)}/public`,
    );
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) return null;
    throw error;
  }
}

export type MarketplaceListingLikeArchive = Tables<"marketplace_listing_like_archive">;
export type MarketplaceListingCommentArchive = Tables<"marketplace_listing_comment_archive">;
export async function checkoutMarketplaceListing(input: {
  listingId: string;
  buyerId: string;
  quantity: number;
  buyerEmail?: string;
}): Promise<{ checkoutUrl: string }> {
  const response = await fetchWithTimeout("/api/marketplace/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  const result = (await response.json()) as {
    checkoutUrl?: string;
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new Error(result.error?.message ?? "Could not complete checkout.");
  }
  if (!result.checkoutUrl) {
    throw new Error("Checkout did not return a Stripe URL.");
  }
  return { checkoutUrl: result.checkoutUrl };
}

export async function getMarketplaceOrderRecords(
  profileId: string,
  role: "buyer" | "seller",
): Promise<MarketplaceOrder[]> {
  const params = new URLSearchParams({ profileId, role });
  return apiRequest<MarketplaceOrder[]>(`marketplace/orders?${params.toString()}`);
}
