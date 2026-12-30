import { redirect } from "next/navigation";
import { authContext, requireUser } from "@/lib/auth/session";
import { loadInfluencerDashboard } from "@/lib/dashboardData";
import { accountSummary, mainAccount } from "@/lib/influencers";
import { qrDataUrl } from "@/lib/qr";

/** The signed-in influencer's own profile, for every page under /dashboard/influencer. */
export async function getInfluencerDashboardContext(path: string) {
  const user = await requireUser(path);
  if (user.role !== "INFLUENCER") redirect("/dashboard");

  const ctx = await authContext();
  const load = ctx ? await loadInfluencerDashboard(ctx) : ({ kind: "error", message: "Your session has expired. Please sign in again." } as const);
  if (load.kind !== "ok") return { user, ctx, load, data: null };

  const inf = load.data;
  const status = inf.status ?? "pending";
  const main = mainAccount(inf.socialAccounts);
  const mediaPassNumber = `PRESS-2027-${inf.id.slice(0, 6).toUpperCase()}`;
  // Only the organisers' decision counts, never the state of the login.
  const approved = status === "approved";
  return {
    user,
    ctx,
    load,
    data: {
      inf,
      status,
      approved,
      main,
      summary: accountSummary(main),
      creatorId: `INF-${inf.id.slice(0, 8).toUpperCase()}`,
      mediaPassNumber,
      badgeQr: approved ? await qrDataUrl(`RAJGIR-PRESS-PASS:${inf.id}:${mediaPassNumber}`) : "",
    },
  };
}
