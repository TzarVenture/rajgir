"use client";

import { useState } from "react";
import Link from "next/link";
import { LuExternalLink, LuStar } from "react-icons/lu";
import { Badge, Card, EmptyState, cn } from "@/components/ui";
import { ReviewConversation } from "@/components/tourism/ReviewConversation";
import type { ApiTourismManagedReview } from "@/lib/api";
import { formatDay, stars } from "@/lib/tourismPackages";

type Data = { average: number | null; count: number; reviews: ApiTourismManagedReview[] };
type Filter = "all" | "unanswered" | "hidden";

const answered = (r: ApiTourismManagedReview) => r.replies.some((x) => x.authorRole === "OWNER");

/**
 * The host's guest reviews, newest first. Each shows the same public conversation as the offer page: the host replies
 * (badged "Host"), edits or deletes their own replies, and reports anything abusive to the organisers.
 */
export function PartnerReviews({ initial, hostUserId }: { initial: Data; hostUserId: string }) {
  const [filter, setFilter] = useState<Filter>("all");
  const reviews = initial.reviews;
  if (!reviews.length) {
    return <EmptyState icon={LuStar} title="No reviews yet" description="Guests can rate their stay or tour after it has taken place. Reviews appear here and on your listings." />;
  }
  const unanswered = reviews.filter((r) => !r.hidden && !answered(r));
  const hidden = reviews.filter((r) => r.hidden);
  const shown = filter === "unanswered" ? unanswered : filter === "hidden" ? hidden : reviews;
  const tabs: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "All", count: reviews.length },
    { key: "unanswered", label: "Waiting for your reply", count: unanswered.length },
    { key: "hidden", label: "Removed by the organisers", count: hidden.length },
  ];

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-4">
        <span className="font-barlow text-4xl font-bold">{initial.average?.toFixed(1) ?? "—"}</span>
        <span className="text-sm text-charcoal-600">
          average from {initial.count} public review{initial.count === 1 ? "" : "s"}
        </span>
      </Card>

      <nav aria-label="Filter reviews" className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={filter === t.key}
            onClick={() => setFilter(t.key)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-semibold",
              filter === t.key ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400",
            )}
          >
            {t.label} ({t.count})
          </button>
        ))}
      </nav>

      {shown.length === 0 ? (
        <p className="rounded-card border border-dashed border-charcoal-300 bg-white p-6 text-center text-sm text-charcoal-600">
          {filter === "unanswered" ? "You have replied to every review." : "Nothing here."}
        </p>
      ) : (
        shown.map((r) => (
          <Card key={r.id} id={`review-${r.id}`} className="scroll-mt-24">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="tracking-wider text-[#C78A12]" aria-label={`${r.rating} out of 5`}>
                {stars(r.rating)}
              </span>
              <span className="font-semibold">{r.authorName}</span>
              <span className="text-xs text-charcoal-500">
                {r.packageTitle} · Ref {r.bookingReference}
                {r.stayDate ? ` · ${formatDay(r.stayDate)}` : ""}
              </span>
              {r.hidden ? <Badge tone="neutral">Removed by the organisers</Badge> : !answered(r) ? <Badge tone="warning">Waiting for your reply</Badge> : null}
              {r.packageId && !r.hidden ? (
                <Link href={`/tourism/${r.packageId}#review-${r.id}`} className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-brand-red hover:underline">
                  See it on your listing <LuExternalLink className="h-3 w-3" aria-hidden />
                </Link>
              ) : null}
            </div>
            {r.comment ? <p className="mt-2 whitespace-pre-line break-words text-sm text-charcoal-700">{r.comment}</p> : null}
            {r.hidden && r.hiddenReason ? <p className="mt-1 text-xs text-charcoal-500">Reason: {r.hiddenReason}</p> : null}
            <ReviewConversation review={r} viewer={{ id: hostUserId, role: "TOURISM_PARTNER" }} ownerUserId={hostUserId} closed={r.hidden} reviewActions={!r.hidden} />
          </Card>
        ))
      )}
    </div>
  );
}
