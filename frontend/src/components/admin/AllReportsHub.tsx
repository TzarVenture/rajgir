"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChatReportsView } from "@/components/admin/ChatReportsView";
import { ReviewReportsPanel } from "@/components/admin/TourismAdminExtras";
import { Badge, Notice } from "@/components/ui";
import type { ApiChatReportList, ApiChatReportStatus, ApiTourismReviewReport } from "@/lib/api";

type Tab = "all" | "reviews" | "chats";

/** Unified admin inbox for every report type: Tourism review/reply reports and Chat reports. */
export function AllReportsHub({
  reviewReports,
  chatData,
  chatError,
  chatStatus,
  reviewError,
}: {
  reviewReports: ApiTourismReviewReport[];
  chatData: ApiChatReportList | null;
  chatError: string | null;
  chatStatus: ApiChatReportStatus | null;
  reviewError: string | null;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("all");
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const openReviews = reviewReports.filter((r) => r.status === "OPEN").length;
  const openChats = chatData?.reports?.filter((r) => r.status === "PENDING").length ?? 0;
  const totalOpen = openReviews + openChats;

  const pill = (active: boolean) =>
    `inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
      active ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
    }`;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">Moderation Reports</h1>
        <p className="mt-1 text-sm text-charcoal-600">
          All user and host reports across chats, tourism reviews, and replies in one place.
        </p>
      </div>

      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
      {reviewError ? <Notice tone="warning">{reviewError}</Notice> : null}

      <div role="tablist" aria-label="Report categories" className="flex flex-wrap gap-2 border-b border-charcoal-200 pb-3">
        <button type="button" role="tab" aria-selected={tab === "all"} className={pill(tab === "all")} onClick={() => setTab("all")}>
          All {totalOpen > 0 ? <Badge tone="warning">{totalOpen} open</Badge> : null}
        </button>
        <button type="button" role="tab" aria-selected={tab === "reviews"} className={pill(tab === "reviews")} onClick={() => setTab("reviews")}>
          Review &amp; Reply Reports {openReviews > 0 ? <Badge tone="warning">{openReviews} open</Badge> : null}
        </button>
        <button type="button" role="tab" aria-selected={tab === "chats"} className={pill(tab === "chats")} onClick={() => setTab("chats")}>
          Chat Reports {openChats > 0 ? <Badge tone="warning">{openChats} open</Badge> : null}
        </button>
      </div>

      {tab === "all" || tab === "reviews" ? (
        <section className="space-y-3">
          {tab === "all" ? <h2 className="text-base font-bold text-charcoal-900">Review &amp; Reply Reports</h2> : null}
          {reviewReports.length > 0 ? (
            <ReviewReportsPanel
              reports={reviewReports}
              onDone={(msg) => {
                setNotice(msg);
                if (msg.tone === "success") router.refresh();
              }}
            />
          ) : (
            <p className="rounded-xl border border-dashed border-charcoal-200 bg-white px-4 py-8 text-center text-sm text-charcoal-500">
              No review or reply reports yet.
            </p>
          )}
        </section>
      ) : null}

      {tab === "all" || tab === "chats" ? (
        <section className="space-y-3">
          {tab === "all" ? <h2 className="text-base font-bold text-charcoal-900">Chat Reports</h2> : null}
          <ChatReportsView data={chatData} error={chatError} status={chatStatus} />
        </section>
      ) : null}
    </div>
  );
}
