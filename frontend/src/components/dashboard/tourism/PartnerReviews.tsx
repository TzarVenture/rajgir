"use client";

import { useState } from "react";
import { LuMessageSquareReply, LuStar } from "react-icons/lu";
import { replyToTourismReviewAction } from "@/app/actions/tourism";
import { Badge, Button, Card, EmptyState, Notice, Textarea } from "@/components/ui";
import type { ApiTourismManagedReview } from "@/lib/api";
import { formatDay, formatInstant, stars } from "@/lib/tourismPackages";

type Data = { average: number | null; count: number; reviews: ApiTourismManagedReview[] };

/** The partner's guest reviews, newest first, each with a public reply box. */
export function PartnerReviews({ initial }: { initial: Data }) {
  const [reviews, setReviews] = useState(initial.reviews);
  if (!reviews.length) {
    return <EmptyState icon={LuStar} title="No reviews yet" description="Guests can rate their stay or tour after it has taken place. Reviews appear here and on your listings." />;
  }
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-4">
        <span className="font-barlow text-4xl font-bold">{initial.average?.toFixed(1) ?? "—"}</span>
        <span className="text-sm text-charcoal-600">
          average from {initial.count} public review{initial.count === 1 ? "" : "s"}
        </span>
      </Card>
      {reviews.map((r) => (
        <ReviewItem key={r.id} review={r} onSaved={(next) => setReviews((list) => list.map((x) => (x.id === next.id ? next : x)))} />
      ))}
    </div>
  );
}

function ReviewItem({ review, onSaved }: { review: ApiTourismManagedReview; onSaved: (r: ApiTourismManagedReview) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(review.partnerReply ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (value: string) => {
    setBusy(true);
    setError(null);
    const res = await replyToTourismReviewAction(review.id, value);
    setBusy(false);
    if (!res.success || !res.data) {
      setError(res.error ?? "We could not save your reply.");
      return;
    }
    onSaved({ ...review, partnerReply: res.data.partnerReply, partnerRepliedAt: res.data.partnerRepliedAt });
    setOpen(false);
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="tracking-wider text-[#C78A12]" aria-label={`${review.rating} out of 5`}>
          {stars(review.rating)}
        </span>
        <span className="font-semibold">{review.authorName}</span>
        <span className="text-xs text-charcoal-500">
          {review.packageTitle} · Ref {review.bookingReference}
          {review.stayDate ? ` · ${formatDay(review.stayDate)}` : ""}
        </span>
        {review.hidden ? <Badge tone="neutral">Hidden by the organisers</Badge> : null}
      </div>
      {review.comment ? <p className="mt-2 whitespace-pre-line text-sm text-charcoal-700">{review.comment}</p> : null}
      {review.hidden && review.hiddenReason ? <p className="mt-1 text-xs text-charcoal-500">Reason: {review.hiddenReason}</p> : null}

      {review.partnerReply && !open ? (
        <p className="mt-3 rounded-lg bg-surface-soft p-3 text-sm text-charcoal-700">
          <span className="font-semibold">Your reply</span> ({formatInstant(review.partnerRepliedAt)}): {review.partnerReply}
        </p>
      ) : null}

      {open ? (
        <div className="mt-3">
          <label htmlFor={`reply-${review.id}`} className="text-xs font-semibold text-charcoal-600">
            Public reply
          </label>
          <Textarea id={`reply-${review.id}`} rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
          {error ? (
            <Notice tone="error" className="mt-2">
              {error}
            </Notice>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => save(text)} loading={busy} disabled={!text.trim()}>
              Post reply
            </Button>
            {review.partnerReply ? (
              <Button size="sm" variant="secondary" onClick={() => save("")} disabled={busy}>
                Remove reply
              </Button>
            ) : null}
            <Button size="sm" variant="tertiary" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="tertiary" icon={LuMessageSquareReply} className="mt-2" onClick={() => setOpen(true)}>
          {review.partnerReply ? "Edit reply" : "Reply"}
        </Button>
      )}
    </Card>
  );
}
