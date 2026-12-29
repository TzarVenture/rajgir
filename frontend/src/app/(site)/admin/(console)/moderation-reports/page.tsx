import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AllReportsHub } from "@/components/admin/AllReportsHub";
import { api, type ApiChatReportStatus, type ApiFeedReportStatus } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";
import { FEED_ERRORS, feedError } from "@/lib/feed/errors";

export const metadata: Metadata = { title: "Moderation Reports | Admin | Rajgir Marathon" };

const STATUSES: ApiChatReportStatus[] = ["PENDING", "UNDER_REVIEW", "RESOLVED", "DISMISSED"];

const FEED_STATUSES: Array<ApiFeedReportStatus | "ALL"> = ["PENDING", "REMOVED", "DISMISSED", "ALL"];

/** Dedicated admin inbox aggregating all moderation reports: chats, tourism reviews and replies, and feed posts. */
export default async function AdminModerationReportsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string; tab?: string; feed?: string }> }) {
  await requireUser("/admin/moderation-reports");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const { status, page, tab, feed } = await searchParams;
  const feedSelected = tab === "feed";
  const feedStatus = FEED_STATUSES.find((s) => s === feed) ?? "PENDING";
  const filter = STATUSES.find((s) => s === status);
  const pageNumber = Math.max(Number.parseInt(page ?? "1", 10) || 1, 1);

  const [reviewsRes, chatsRes, feedRes] = await Promise.all([
    api.tourism.adminReports(ctx).catch(() => null),
    api.admin.chatReports({ status: filter, page: feedSelected ? 1 : pageNumber }, ctx),
    api.feed.adminReports({ status: feedStatus === "ALL" ? undefined : feedStatus, page: feedSelected ? pageNumber : 1 }, ctx),
  ]);

  return (
    <AllReportsHub
      reviewReports={reviewsRes?.success ? (reviewsRes.data ?? []) : []}
      reviewError={reviewsRes && !reviewsRes.success ? (reviewsRes.error ?? "Could not load review reports.") : null}
      chatData={chatsRes.success ? (chatsRes.data ?? null) : null}
      chatError={chatsRes.success ? null : (chatsRes.error ?? "Could not load chat reports.")}
      chatStatus={filter ?? null}
      feedData={feedRes.success ? (feedRes.data ?? null) : null}
      feedError={feedRes.success ? null : feedError(feedRes, FEED_ERRORS.reports)}
      feedStatus={feedStatus}
      feedSelected={feedSelected}
    />
  );
}
