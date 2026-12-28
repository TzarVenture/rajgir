"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LuPencil, LuStar } from "react-icons/lu";
import { reviewTourismBookingAction } from "@/app/actions/tourism";
import { Button, Card, Notice, Textarea } from "@/components/ui";
import type { ApiTourismGuestBooking, ApiTourismRating, ApiTourismReview } from "@/lib/api";
import { stars } from "@/lib/tourismPackages";
import { ReviewConversation, ReplyAvatar } from "./ReviewConversation";

interface Props {
  packageId: string;
  partnerName?: string | null;
  reviews: ApiTourismReview[];
  rating: ApiTourismRating;
  currentUserId: string | null;
  currentUserRole: string | null;
  ownerUserId: string | null;
  reviewableBooking: ApiTourismGuestBooking | null;
}

export function PackageReviews({
  packageId,
  partnerName,
  reviews,
  rating,
  currentUserId,
  currentUserRole,
  ownerUserId,
  reviewableBooking,
}: Props) {
  const router = useRouter();

  // Inline review form state (for signed-in user with a confirmed booking)
  const existingReview = reviewableBooking?.review ?? null;
  const [showReviewForm, setShowReviewForm] = useState(Boolean(reviewableBooking && !existingReview));
  const [score, setScore] = useState(existingReview?.rating ?? 5);
  const [comment, setComment] = useState(existingReview?.comment ?? "");
  const [reviewBusy, setReviewBusy] = useState(false);

  // Inline review edit state (per review card)
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [editReviewScore, setEditReviewScore] = useState(5);
  const [editReviewComment, setEditReviewComment] = useState("");
  const [editReviewBusy, setEditReviewBusy] = useState(false);

  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewableBooking) return;
    setReviewBusy(true);
    setFeedback(null);
    const res = await reviewTourismBookingAction(reviewableBooking.id, score, comment.trim() || undefined);
    setReviewBusy(false);
    if (!res.success) {
      setFeedback({ tone: "error", text: res.error ?? "Could not save your review." });
      return;
    }
    setShowReviewForm(false);
    setFeedback({ tone: "success", text: existingReview ? "Your review was updated." : "Thank you! Your review is now live." });
    router.refresh();
  };

  const submitReviewEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewableBooking) return;
    setEditReviewBusy(true);
    setFeedback(null);
    const res = await reviewTourismBookingAction(reviewableBooking.id, editReviewScore, editReviewComment.trim() || undefined);
    setEditReviewBusy(false);
    if (!res.success) {
      setFeedback({ tone: "error", text: res.error ?? "Could not update your review." });
      return;
    }
    setEditingReviewId(null);
    setFeedback({ tone: "success", text: "Your review was updated." });
    router.refresh();
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold">Guest reviews</h2>
        <div className="flex items-center gap-3">
          {rating.count && rating.average != null ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-charcoal-800">
              <span className="inline-flex items-center gap-0.5 rounded bg-charcoal-900 px-1.5 py-0.5 text-xs font-bold text-white">
                <LuStar className="h-3 w-3" aria-hidden /> {rating.average.toFixed(1)}
              </span>
              {rating.count} review{rating.count === 1 ? "" : "s"}
            </span>
          ) : (
            <span className="text-sm text-charcoal-500">No reviews yet</span>
          )}
          {reviewableBooking && !existingReview && !showReviewForm ? (
            <Button size="sm" variant="secondary" onClick={() => setShowReviewForm(true)}>
              Write a review
            </Button>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <Notice tone={feedback.tone} className="mt-3">
          {feedback.text}
        </Notice>
      ) : null}

      {reviewableBooking && showReviewForm ? (
        <form onSubmit={submitReview} className="mt-4 space-y-3 rounded-lg border border-charcoal-200 bg-surface-soft p-4">
          <p className="text-sm font-bold text-charcoal-900">{existingReview ? "Edit your review" : "Share your experience"}</p>
          <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-label={`${n} star${n === 1 ? "" : "s"}`}
                aria-checked={score === n}
                role="radio"
                onClick={() => setScore(n)}
                className={`text-2xl leading-none transition ${n <= score ? "text-[#C78A12]" : "text-charcoal-300 hover:text-[#C78A12]/60"}`}
              >
                ★
              </button>
            ))}
            <span className="ml-2 text-xs font-semibold text-charcoal-600">{score} / 5</span>
          </div>
          <Textarea
            rows={3}
            maxLength={1000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Tell other runners about the stay, location, and host..."
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" loading={reviewBusy}>
              {existingReview ? "Save changes" : "Post review"}
            </Button>
            {existingReview ? (
              <Button type="button" size="sm" variant="tertiary" onClick={() => setShowReviewForm(false)}>
                Cancel
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}

      {reviews.length ? (
        <ul className="mt-5 space-y-4">
          {reviews.map((r) => {
            // The guest edits the review that belongs to their own booking of this offer.
            const canEdit = Boolean(reviewableBooking && existingReview && existingReview.id === r.id);
            return (
              <li key={r.id} id={`review-${r.id}`} className="scroll-mt-24 rounded-xl border border-charcoal-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <ReplyAvatar name={r.authorName} role="USER" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-charcoal-900">{r.authorName}</span>
                        <span className="text-xs text-charcoal-500">{new Date(r.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}</span>
                      </div>
                      <span className="mt-0.5 block text-sm leading-none tracking-wider text-[#C78A12]" aria-label={`${r.rating} out of 5`}>
                        {stars(r.rating)}
                      </span>
                    </div>
                  </div>
                  {canEdit && editingReviewId !== r.id ? (
                    <Button
                      size="sm"
                      variant="tertiary"
                      icon={LuPencil}
                      onClick={() => {
                        setEditingReviewId(r.id);
                        setEditReviewScore(r.rating);
                        setEditReviewComment(r.comment ?? "");
                      }}
                    >
                      Edit my review
                    </Button>
                  ) : null}
                </div>

                {editingReviewId === r.id ? (
                  <form onSubmit={submitReviewEdit} className="mt-3 space-y-2.5 rounded-lg border border-charcoal-200 bg-surface-soft p-3">
                    <div className="flex items-center gap-1" role="radiogroup" aria-label="Edit rating">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          aria-label={`${n} star${n === 1 ? "" : "s"}`}
                          aria-checked={editReviewScore === n}
                          role="radio"
                          onClick={() => setEditReviewScore(n)}
                          className={`text-xl leading-none transition ${n <= editReviewScore ? "text-[#C78A12]" : "text-charcoal-300 hover:text-[#C78A12]/60"}`}
                        >
                          ★
                        </button>
                      ))}
                      <span className="ml-2 text-xs font-semibold text-charcoal-600">{editReviewScore} / 5</span>
                    </div>
                    <Textarea aria-label="Your review" rows={3} maxLength={1000} value={editReviewComment} onChange={(e) => setEditReviewComment(e.target.value)} />
                    <div className="flex items-center gap-2">
                      <Button type="submit" size="sm" loading={editReviewBusy}>
                        Save changes
                      </Button>
                      <Button type="button" size="sm" variant="tertiary" onClick={() => setEditingReviewId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : r.comment ? (
                  <p className="mt-3 whitespace-pre-line break-words text-sm leading-relaxed text-charcoal-800">{r.comment}</p>
                ) : null}

                <ReviewConversation
                  review={r}
                  viewer={currentUserId ? { id: currentUserId, role: currentUserRole } : null}
                  ownerUserId={ownerUserId}
                  signInHref={`/login?redirect=${encodeURIComponent(`/tourism/${packageId}#review-${r.id}`)}`}
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-charcoal-500">
          {reviewableBooking ? "Be the first to review this offer." : `Guests can rate ${partnerName ? `${partnerName}'s offer` : "this offer"} after their stay or tour has taken place.`}
        </p>
      )}
    </Card>
  );
}
