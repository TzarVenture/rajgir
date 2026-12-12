import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppealsView } from "@/components/admin/AppealsView";
import { APPEAL_META } from "@/lib/admin/appeals";
import { loadAllPending } from "@/lib/admin/appeals.server";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Appeals | Admin | Rajgir Marathon" };

/**
 * Every open appeal across queues (profiles, runner limit, community limit, member limit, late entry), oldest
 * first. The staff-only check is in admin/layout.tsx and enforced again by every admin API call.
 */
export default async function AppealsOverviewPage() {
  await requireUser("/admin/appeals");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const [summary, pending] = await Promise.all([api.admin.appealsSummary(ctx), loadAllPending(ctx)]);
  const error = pending.failed.length
    ? `Could not load: ${pending.failed.map((k) => APPEAL_META[k].label).join(", ")}.`
    : !summary.success
      ? (summary.error ?? "Could not load the counts.")
      : null;

  return <AppealsView view="all" rows={pending.rows} status="pending" counts={summary.success ? (summary.data ?? null) : null} error={error} />;
}
