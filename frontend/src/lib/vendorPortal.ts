import {
  api,
  type ApiPartnerDashboard,
  type ApiVendorMessage,
  type ApiVendorProducts,
  type ApiVendorStallReceipt,
  type ApiVendorStallsResponse,
} from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";

export interface VendorPortalData {
  dashboard: ApiPartnerDashboard;
  stalls: ApiVendorStallsResponse | null;
  orders: ApiVendorStallReceipt[] | null;
  products: ApiVendorProducts | null;
  messages: ApiVendorMessage[] | null;
}

/** Everything the vendor portal pages show, loaded in parallel (each part is null if the API is unreachable). */
export async function loadVendorPortal(
  opts: { stalls?: boolean; orders?: boolean; products?: boolean; messages?: boolean } = {},
): Promise<VendorPortalData> {
  const [dashboard, ctx] = await Promise.all([requirePartnerDashboard("VENDOR"), authContext()]);
  const [stallsRes, ordersRes, productsRes, messagesRes] = await Promise.all([
    opts.stalls && ctx ? api.partners.vendorStalls(ctx) : Promise.resolve(null),
    opts.orders && ctx ? api.partners.vendorOrders(ctx) : Promise.resolve(null),
    opts.products && ctx ? api.partners.vendorProducts(ctx) : Promise.resolve(null),
    opts.messages && ctx ? api.partners.vendorMessages(ctx) : Promise.resolve(null),
  ]);
  return {
    dashboard,
    stalls: stallsRes?.success && stallsRes.data ? stallsRes.data : null,
    orders: ordersRes?.success && ordersRes.data ? ordersRes.data : null,
    products: productsRes?.success && productsRes.data ? productsRes.data : null,
    messages: messagesRes?.success && messagesRes.data ? messagesRes.data.messages : null,
  };
}
