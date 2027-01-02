import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AllReportsHub } from "@/components/admin/AllReportsHub";
import { api, type ApiChatReportStatus, type ApiFeedReportStatus } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";
import { FEED_ERRORS, feedError } from "@/lib/feed/errors";

export const metadata: Metadata = { title: "Moderation Reports | Admin | Rajgir Marathon" };

const STATUSES: ApiChatReportStatus[] = ["PENDING", "UNDER_REVIEW", "RESOLVED", "DISMISSED"];

const FEED_STATUSES: Array<ApiFeedReportStatus | "ALL"> = ["PENDING", "REMOVED", "DISMISSED", "ALL"];

/** Dedicated admin inbox aggregating all moderation reports: chats, tourism reviews and replies, feed posts and runner statuses. */
export default async function AdminModerationReportsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string; tab?: string; feed?: string }> }) {
  await requireUser("/admin/moderation-reports");
  const ctx = await authContext();
  if (!ctx) redirect("/login");

  const { status, page, tab, feed } = await searchParams;
  const selected = tab === "feed" || tab === "status" || tab === "packages" ? tab : null;
  const feedStatus = FEED_STATUSES.find((s) => s === feed) ?? "PENDING";
  const filter = STATUSES.find((s) => s === status);
  const pageNumber = Math.max(Number.parseInt(page ?? "1", 10) || 1, 1);

  const postFilter = feedStatus === "ALL" ? undefined : feedStatus;

  const [reviewsRes, packagesRes, chatsRes, feedRes, statusRes] = await Promise.all([
    api.tourism.adminReports(ctx).catch(() => null),
    api.tourism.adminPackageReports(ctx).catch(() => null),
    api.admin.chatReports({ status: filter, page: selected ? 1 : pageNumber }, ctx),
    api.feed.adminReports({ status: postFilter, page: selected === "feed" ? pageNumber : 1 }, ctx),
    api.statuses.adminReports({ status: postFilter, page: selected === "status" ? pageNumber : 1 }, ctx),
  ]);

  // Shown by the same panel as feed posts: one photo or video at most, and a note when it is no longer showing.
  const statuses = statusRes.success && statusRes.data ? statusRes.data : null;
  const now = new Date().toISOString();
  const statusData = statuses && {
    ...statuses,
    reports: statuses.reports.map(({ post, ...report }) => ({
      ...report,
      post: {
        id: post.id,
        body: post.body,
        author: post.author,
        reportCount: post.reportCount,
        media: post.mediaUrl && post.kind !== "TEXT" ? [{ id: post.id, kind: post.kind, url: post.mediaUrl }] : [],
        note:
          post.state === "DELETED"
            ? "The runner has deleted this status."
            : post.expiresAt <= now
              ? "This status has expired and is no longer shown."
              : post.kind !== "TEXT" && !post.mediaUrl
                ? "The photo or video could not be loaded."
                : undefined,
      },
    })),
  };

  return (
    <AllReportsHub
      reviewReports={reviewsRes?.success ? (reviewsRes.data ?? []) : []}
      reviewError={reviewsRes && !reviewsRes.success ? (reviewsRes.error ?? "Could not load review reports.") : null}
      packageReports={packagesRes?.success ? (packagesRes.data ?? []) : []}
      packageError={packagesRes && !packagesRes.success ? (packagesRes.error ?? "Could not load package reports.") : null}
      chatData={chatsRes.success ? (chatsRes.data ?? null) : null}
      chatError={chatsRes.success ? null : (chatsRes.error ?? "Could not load chat reports.")}
      chatStatus={filter ?? null}
      feedData={feedRes.success ? (feedRes.data ?? null) : null}
      feedError={feedRes.success ? null : feedError(feedRes, FEED_ERRORS.reports)}
      statusData={statusData}
      statusError={statusRes.success ? null : feedError(statusRes, "We couldn't load the status reports right now. Please try again in a moment.")}
      feedStatus={feedStatus}
      selected={selected}
    />
  );
}
