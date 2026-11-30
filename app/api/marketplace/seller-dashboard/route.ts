import { connection } from "next/server";
import { ApiError, apiErrorResponse, databaseError, json, requireUuid } from "@/lib/server/api-utils";
import { mapInBatches } from "@/lib/server/query-batches";
import { getSellerStripeAccountState, getSupabaseAdminClient } from "@/lib/server/stripe-marketplace";

const pageSize = 500;

async function loadSellerListingMetrics(profileId: string) {
  const supabase = getSupabaseAdminClient();
  const [activeResult, soldResult] = await Promise.all([
    supabase
      .from("marketplace_listing")
      .select("id", { count: "exact", head: true })
      .eq("seller_id", profileId)
      .eq("status", "available")
      .gt("quantity", 0),
    supabase
      .from("marketplace_listing")
      .select("id", { count: "exact", head: true })
      .eq("seller_id", profileId)
      .eq("status", "sold"),
  ]);
  if (activeResult.error) databaseError("Could not count active seller listings", activeResult.error);
  if (soldResult.error) databaseError("Could not count sold seller listings", soldResult.error);
  return {
    activeListings: activeResult.count ?? 0,
    soldListings: soldResult.count ?? 0,
  };
}

async function loadRecentSellerListings(profileId: string) {
  const { data, error } = await getSupabaseAdminClient()
    .from("marketplace_listing")
    .select("id,title,status,price,quantity,photos,created_at")
    .eq("seller_id", profileId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .limit(5);
  if (error) databaseError("Could not load seller listings", error);
  return data.map((listing) => ({
    id: listing.id,
    title: listing.title,
    status: listing.status,
    price: Number(listing.price),
    quantity: listing.quantity,
    image: listing.photos[0] ?? null,
    createdAt: listing.created_at,
  }));
}

async function loadSellerOrders(profileId: string) {
  const supabase = getSupabaseAdminClient();
  type SellerOrder = {
    id: string;
    listing_title: string;
    listing_photos: string[];
    buyer_name: string;
    buyer_location: string | null;
    quantity: number;
    unit_price: number;
    total_price: number;
    payment_status: string;
    created_at: string;
  };
  const orderQuery = () => supabase
      .from("marketplace_orders")
      .select("id,listing_title,listing_photos,buyer_name,buyer_location,quantity,unit_price,total_price,payment_status,created_at")
      .eq("seller_id", profileId);
  const { data: firstPage, error: firstPageError } = await orderQuery()
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(0, pageSize - 1);
  if (firstPageError) databaseError("Could not load seller orders", firstPageError);
  const orders: SellerOrder[] = [...firstPage];
  if (firstPage.length === pageSize) {
    const { count, error: countError } = await supabase
      .from("marketplace_orders")
      .select("id", { count: "exact", head: true })
      .eq("seller_id", profileId);
    if (countError) databaseError("Could not count seller orders", countError);

    const pageCount = Math.ceil((count ?? firstPage.length) / pageSize);
    const laterPages = await mapInBatches(
      Math.max(0, pageCount - 1),
      4,
      (pageIndex) =>
        orderQuery()
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .range((pageIndex + 1) * pageSize, (pageIndex + 2) * pageSize - 1),
    );
    for (const page of laterPages) {
      if (page.error) databaseError("Could not load seller orders", page.error);
      orders.push(...page.data);
    }
  }
  return orders;
}

export async function GET(request: Request) {
  await connection();
  try {
    const profileId = requireUuid(new URL(request.url).searchParams.get("profileId"), "profileId");
    const seller = await getSellerStripeAccountState(profileId);
    if (!seller.profile) throw new ApiError(404, "PROFILE_NOT_FOUND", "The seller profile could not be found.");

    const stripe = {
      status: seller.status,
      paymentEligible: seller.paymentEligible,
      detailsSubmitted: seller.detailsSubmitted,
      chargesEnabled: seller.chargesEnabled,
      payoutsEnabled: seller.payoutsEnabled,
    };
    if (!seller.paymentEligible) {
      return json({ stripe, metrics: null, orders: [], recentListings: [] });
    }

    const [listingMetrics, recentListings, orders] = await Promise.all([
      loadSellerListingMetrics(profileId),
      loadRecentSellerListings(profileId),
      loadSellerOrders(profileId),
    ]);
    let completedSales = 0;
    let verifiedSales = 0;
    let pendingOrders = 0;
    for (const order of orders) {
      if (order.payment_status === "paid" || order.payment_status === "legacy") {
        completedSales += Number(order.total_price);
      }
      if (order.payment_status === "paid") verifiedSales += Number(order.total_price);
      if (order.payment_status === "pending") pendingOrders += 1;
    }
    const metrics = {
      activeListings: listingMetrics.activeListings,
      soldListings: listingMetrics.soldListings,
      totalOrders: orders.length,
      totalSales: completedSales,
      verifiedSales,
      pendingOrders,
    };

    return json({
      stripe,
      metrics,
      orders,
      recentListings,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
