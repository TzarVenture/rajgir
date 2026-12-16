import { api, type ApiPartnerDashboard, type ApiVendorStallReceipt, type ApiVendorStallsResponse } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";

export interface VendorPortalData {
  dashboard: ApiPartnerDashboard;
  stalls: ApiVendorStallsResponse | null;
  orders: ApiVendorStallReceipt[] | null;
}

/** Everything the vendor portal pages show, loaded in parallel (stalls/orders are null if the API is unreachable). */
export async function loadVendorPortal(opts: { stalls?: boolean; orders?: boolean } = {}): Promise<VendorPortalData> {
  const [dashboard, ctx] = await Promise.all([requirePartnerDashboard("VENDOR"), authContext()]);
  const [stallsRes, ordersRes] = await Promise.all([
    opts.stalls && ctx ? api.partners.vendorStalls(ctx) : Promise.resolve(null),
    opts.orders && ctx ? api.partners.vendorOrders(ctx) : Promise.resolve(null),
  ]);
  return {
    dashboard,
    stalls: stallsRes?.success && stallsRes.data ? stallsRes.data : null,
    orders: ordersRes?.success && ordersRes.data ? ordersRes.data : null,
  };
}
