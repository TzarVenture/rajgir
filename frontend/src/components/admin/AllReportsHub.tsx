"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LuCircleDashed, LuFlag, LuMessageSquare, LuNewspaper, LuStar } from "react-icons/lu";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { ChatReportsView } from "@/components/admin/ChatReportsView";
import { FeedReportsPanel, type ReportRows } from "@/components/admin/FeedReportsPanel";
import { PackageReportsPanel } from "@/components/admin/PackageReportsPanel";
import { ReviewReportsPanel } from "@/components/admin/TourismAdminExtras";
import { Badge, Notice } from "@/components/ui";
import type { ApiChatReportList, ApiChatReportStatus, ApiFeedReportList, ApiFeedReportStatus, ApiTourismPackageReport, ApiTourismReviewReport } from "@/lib/api";

type Tab = "reviews" | "packages" | "chats" | "feed" | "status";

/**
 * Clean, full-width tabbed Moderation Reports inbox:
 * - Tab 1: Review & Reply Reports (flagged tourism reviews & host replies)
 * - Tab 2: Chat Reports (reported conversations with saved evidence)
 * No cramped side-by-side cards, no horizontal scrollbars, no nested headings.
 */
export function AllReportsHub({
  reviewReports,
  packageReports,
  packageError,
  chatData,
  chatError,
  chatStatus,
  reviewError,
  feedData,
  feedError,
  statusData,
  statusError,
  feedStatus,
  selected,
}: {
  reviewReports: ApiTourismReviewReport[];
  packageReports: ApiTourismPackageReport[];
  packageError: string | null;
  chatData: ApiChatReportList | null;
  chatError: string | null;
  chatStatus: ApiChatReportStatus | null;
  reviewError: string | null;
  feedData: ApiFeedReportList | null;
  feedError: string | null;
  statusData: ReportRows | null;
  statusError: string | null;
  /** Filter of the feed and status tabs. */
  feedStatus: ApiFeedReportStatus | "ALL";
  /** The tab the URL asked for. */
  selected: "feed" | "status" | "packages" | null;
}) {
  const router = useRouter();
  // Default to the tab requested by URL query (?status=...) or Chat Reports first (left tab).
  const openReviews = reviewReports.filter((r) => r.status === "OPEN").length;
  const openPackages = packageReports.filter((r) => r.status === "OPEN").length;
  const openChats = chatData?.reports?.filter((r) => r.status === "PENDING").length ?? 0;
  const openFeed = feedData?.pending ?? 0;
  const openStatuses = statusData?.pending ?? 0;
  const [tab, setTab] = useState<Tab>(
    selected ?? (chatStatus || openChats > 0 ? "chats" : openPackages > 0 ? "packages" : openReviews > 0 ? "reviews" : openFeed > 0 ? "feed" : openStatuses > 0 ? "status" : "chats"),
  );
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const tabs: Array<{ key: Tab; label: string; icon: typeof LuStar; count: number }> = [
    { key: "chats", label: "Chat Reports", icon: LuMessageSquare, count: openChats },
    { key: "packages", label: "Package Reports", icon: LuFlag, count: openPackages },
    { key: "reviews", label: "Review & Reply Reports", icon: LuStar, count: openReviews },
    { key: "feed", label: "Feed Reports", icon: LuNewspaper, count: openFeed },
    { key: "status", label: "Status Reports", icon: LuCircleDashed, count: openStatuses },
  ];

  return (
    <div className="space-y-5">
      <DashboardHeading
        title="Moderation Reports"
        subtitle="Review flagged tourism packages, reviews, host replies, reported chats, feed posts and runner statuses."
      />

      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
      {reviewError ? <Notice tone="warning">{reviewError}</Notice> : null}
      {packageError ? <Notice tone="warning">{packageError}</Notice> : null}

      <nav role="tablist" aria-label="Moderation report sections" className="flex flex-wrap items-center gap-1 border-b border-charcoal-200">
        {tabs.map((t) => {
          const isActive = tab === t.key;
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setTab(t.key)}
              className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold transition ${
                isActive
                  ? "border-brand-red text-brand-red-dark"
                  : "border-transparent text-charcoal-600 hover:border-charcoal-300 hover:text-charcoal-900"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden />
              <span>{t.label}</span>
              {t.count > 0 ? <Badge tone="warning">{t.count}</Badge> : null}
            </button>
          );
        })}
      </nav>

      {tab === "feed" ? (
        <FeedReportsPanel data={feedData} error={feedError} status={feedStatus} />
      ) : tab === "status" ? (
        <FeedReportsPanel kind="status" data={statusData} error={statusError} status={feedStatus} />
      ) : tab === "packages" ? (
        <PackageReportsPanel
          reports={packageReports}
          onDone={(msg) => {
            setNotice(msg);
            if (msg.tone === "success") router.refresh();
          }}
        />
      ) : tab === "reviews" ? (
        reviewReports.length > 0 ? (
          <ReviewReportsPanel
            reports={reviewReports}
            onDone={(msg) => {
              setNotice(msg);
              if (msg.tone === "success") router.refresh();
            }}
          />
        ) : (
          <p className="rounded-card border border-dashed border-charcoal-300 bg-white px-4 py-10 text-center text-sm text-charcoal-500">
            No review or reply reports yet.
          </p>
        )
      ) : (
        <ChatReportsView data={chatData} error={chatError} status={chatStatus} embedded basePath="/admin/moderation-reports" />
      )}
    </div>
  );
}
