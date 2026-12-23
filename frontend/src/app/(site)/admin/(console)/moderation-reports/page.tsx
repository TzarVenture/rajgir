import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AllReportsHub } from "@/components/admin/AllReportsHub";
import { api, type ApiChatReportStatus } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Moderation Reports | Admin | Rajgir Marathon" };

const STATUSES: ApiChatReportStatus[] = ["PENDING", "UNDER_REVIEW", "RESOLVED", "DISMISSED"];

/** Dedicated admin inbox aggregating all moderation reports: chat reports and tourism review/reply reports. */
export default async function AdminModerationReportsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  await requireUser("/admin/moderation-reports");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const { status, page } = await searchParams;
  const filter = STATUSES.find((s) => s === status);
  const pageNumber = Math.max(Number.parseInt(page ?? "1", 10) || 1, 1);

  const [reviewsRes, chatsRes] = await Promise.all([
    api.tourism.adminReports(ctx).catch(() => null),
    api.admin.chatReports({ status: filter, page: pageNumber }, ctx),
  ]);

  return (
    <AllReportsHub
      reviewReports={reviewsRes?.success ? (reviewsRes.data ?? []) : []}
      reviewError={reviewsRes && !reviewsRes.success ? (reviewsRes.error ?? "Could not load review reports.") : null}
      chatData={chatsRes.success ? (chatsRes.data ?? null) : null}
      chatError={chatsRes.success ? null : (chatsRes.error ?? "Could not load chat reports.")}
      chatStatus={filter ?? null}
    />
  );
}
