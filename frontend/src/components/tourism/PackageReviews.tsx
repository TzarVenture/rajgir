"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LuBadgeCheck, LuFlag, LuMessageSquare, LuPencil, LuShieldCheck, LuStar, LuTrash2 } from "react-icons/lu";
import {
  addReviewReplyAction,
  deleteReplyAction,
  deleteReviewAction,
  reportReplyAction,
  reportReviewAction,
  reviewTourismBookingAction,
  updateReplyAction,
} from "@/app/actions/tourism";
import { Badge, Button, Card, Field, Modal, Notice, Textarea } from "@/components/ui";
import type { ApiTourismGuestBooking, ApiTourismRating, ApiTourismReview } from "@/lib/api";
import { stars } from "@/lib/tourismPackages";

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

type ReportTarget = { kind: "review" | "reply"; id: string; snippet: string } | null;
type DeleteTarget = { kind: "review" | "reply"; id: string; snippet: string } | null;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function Avatar({ name, role = "USER", size = "md" }: { name: string; role?: string; size?: "sm" | "md" }) {
  const tone =
    role === "OWNER"
      ? "bg-emerald-100 text-emerald-800 border-emerald-200"
      : role === "ADMIN"
        ? "bg-brand-red text-white border-brand-red"
        : "bg-charcoal-100 text-charcoal-700 border-charcoal-200";
  const dims = size === "sm" ? "h-7 w-7 text-[11px]" : "h-9 w-9 text-xs";
  return (
    <span aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-full border font-bold ${dims} ${tone}`}>
      {getInitials(name)}
    </span>
  );
}

function RoleBadge({ role }: { role: string }) {
  if (role === "OWNER") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
        <LuBadgeCheck className="h-3 w-3 shrink-0" aria-hidden />
        Tour Host
      </span>
    );
  }
  if (role === "ADMIN") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-brand-red px-2 py-0.5 text-[11px] font-semibold text-white">
        <LuShieldCheck className="h-3 w-3 shrink-0" aria-hidden />
        Admin
      </span>
    );
  }
  return null;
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
  const isAdmin = currentUserRole === "SUPER_ADMIN";
  const isOwner = Boolean(currentUserId && ownerUserId && currentUserId === ownerUserId);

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

  // Inline reply state
  const [replyOpenFor, setReplyOpenFor] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);

  // Inline reply edit state
  const [editingReplyId, setEditingReplyId] = useState<string | null>(null);
  const [editReplyText, setEditReplyText] = useState("");
  const [editReplyBusy, setEditReplyBusy] = useState(false);

  // Delete / report state
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget>(null);
  const [reportReason, setReportReason] = useState("");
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

  const submitReply = async (reviewId: string) => {
    const body = replyText.trim();
    if (!body) return;
    setReplyBusy(true);
    setFeedback(null);
    const res = await addReviewReplyAction(reviewId, body, packageId);
    setReplyBusy(false);
    if (!res.success) {
      setFeedback({ tone: "error", text: res.error ?? "Could not post reply." });
      return;
    }
    setReplyText("");
    setReplyOpenFor(null);
    setFeedback({ tone: "success", text: "Reply posted." });
    router.refresh();
  };

  const submitReplyEdit = async (replyId: string) => {
    const body = editReplyText.trim();
    if (!body) return;
    setEditReplyBusy(true);
    setFeedback(null);
    const res = await updateReplyAction(replyId, body, packageId);
    setEditReplyBusy(false);
    if (!res.success) {
      setFeedback({ tone: "error", text: res.error ?? "Could not update reply." });
      return;
    }
    setEditingReplyId(null);
    setEditReplyText("");
    setFeedback({ tone: "success", text: "Reply updated." });
    router.refresh();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    setFeedback(null);
    const res =
      deleteTarget.kind === "review"
        ? await deleteReviewAction(deleteTarget.id, packageId)
        : await deleteReplyAction(deleteTarget.id, packageId);
    setBusyId(null);
    if (!res.success) {
      setFeedback({ tone: "error", text: res.error ?? `Could not delete ${deleteTarget.kind}.` });
      return;
    }
    setDeleteTarget(null);
    setFeedback({ tone: "success", text: deleteTarget.kind === "review" ? "Review deleted." : "Reply deleted." });
    router.refresh();
  };

  const submitReport = async () => {
    if (!reportTarget) return;
    const reason = reportReason.trim();
    if (reason.length < 3) {
      setFeedback({ tone: "error", text: "Please enter a short reason for reporting." });
      return;
    }
    setBusyId(reportTarget.id);
    const res =
      reportTarget.kind === "review"
        ? await reportReviewAction(reportTarget.id, reason)
        : await reportReplyAction(reportTarget.id, reason);
    setBusyId(null);
    if (!res.success) {
      setFeedback({ tone: "error", text: res.error ?? "Could not submit report." });
      return;
    }
    setReportTarget(null);
    setReportReason("");
    setFeedback({ tone: "success", text: "Reported to the organisers for admin review." });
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
            const isReviewAuthor = Boolean(currentUserId && r.userId && currentUserId === r.userId);
            const canDeleteReview = isAdmin || isReviewAuthor;
            const canReportReview = isOwner && !isReviewAuthor;
            const reviewRole = r.userId && ownerUserId && r.userId === ownerUserId ? "OWNER" : "USER";
            const replies = r.replies ?? [];

            return (
              <li key={r.id} className="rounded-xl border border-charcoal-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <Avatar name={r.authorName} role={reviewRole} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-charcoal-900">{r.authorName}</span>
                        {reviewRole === "OWNER" ? <RoleBadge role="OWNER" /> : null}
                        <span className="text-xs text-charcoal-500">
                          {new Date(r.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span className="text-sm leading-none tracking-wider text-[#C78A12]" aria-label={`${r.rating} out of 5`}>
                          {stars(r.rating)}
                        </span>
                        <span className="text-xs font-semibold tabular-nums text-charcoal-600">{r.rating.toFixed(1)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {isReviewAuthor && reviewableBooking ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingReviewId(r.id);
                          setEditReviewScore(r.rating);
                          setEditReviewComment(r.comment ?? "");
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-charcoal-200 bg-white px-2.5 py-1 font-semibold text-charcoal-700 hover:bg-charcoal-50 hover:text-charcoal-900"
                      >
                        <LuPencil className="h-3.5 w-3.5" aria-hidden /> Edit
                      </button>
                    ) : null}
                    {currentUserId ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReplyOpenFor(replyOpenFor === r.id ? null : r.id);
                          setReplyText("");
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-charcoal-200 bg-white px-2.5 py-1 font-semibold text-charcoal-700 hover:bg-charcoal-50 hover:text-charcoal-900"
                      >
                        <LuMessageSquare className="h-3.5 w-3.5" aria-hidden /> Reply
                      </button>
                    ) : null}
                    {canReportReview ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReportTarget({ kind: "review", id: r.id, snippet: r.comment ?? `${r.rating}★ review by ${r.authorName}` });
                          setReportReason("");
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100"
                      >
                        <LuFlag className="h-3.5 w-3.5" aria-hidden /> Report
                      </button>
                    ) : null}
                    {canDeleteReview ? (
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => setDeleteTarget({ kind: "review", id: r.id, snippet: r.comment ?? `${r.rating}★ review by ${r.authorName}` })}
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                      >
                        <LuTrash2 className="h-3.5 w-3.5" aria-hidden /> Delete
                      </button>
                    ) : null}
                  </div>
                </div>

                {editingReviewId === r.id ? (
                  <form onSubmit={submitReviewEdit} className="mt-3 space-y-2.5 rounded-lg border border-charcoal-200 bg-surface-soft p-3 pl-4 sm:ml-12">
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
                    <Textarea rows={3} maxLength={1000} value={editReviewComment} onChange={(e) => setEditReviewComment(e.target.value)} />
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
                  <p className="mt-3 whitespace-pre-line pl-12 text-sm leading-relaxed text-charcoal-800">{r.comment}</p>
                ) : null}

                {/* Threaded replies */}
                {replies.length > 0 ? (
                  <ul className="ml-4 mt-4 space-y-2.5 border-l-2 border-charcoal-200 pl-4">
                    {replies.map((rep) => {
                      const isReplyAuthor = Boolean(currentUserId && rep.userId && currentUserId === rep.userId);
                      const canDeleteRep = isAdmin || isReplyAuthor;
                      const canReportRep = isOwner && !isReplyAuthor;
                      const replyCardStyle =
                        rep.authorRole === "OWNER"
                          ? "border-emerald-200/70 bg-emerald-50/40"
                          : rep.authorRole === "ADMIN"
                            ? "border-brand-red/25 bg-brand-red-light/40"
                            : "border-charcoal-200/80 bg-surface-soft";
                      return (
                        <li key={rep.id} className={`rounded-lg border px-3.5 py-3 text-sm ${replyCardStyle}`}>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-start gap-2.5">
                              <Avatar name={rep.authorName} role={rep.authorRole} size="sm" />
                              <div className="min-w-0 flex-1">
                                <p className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-charcoal-900">{rep.authorName}</span>
                                  <RoleBadge role={rep.authorRole} />
                                  <span className="text-xs text-charcoal-500">
                                    {new Date(rep.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}
                                  </span>
                                </p>
                                {editingReplyId === rep.id ? (
                                  <div className="mt-2 space-y-2">
                                    <Textarea rows={2} maxLength={1000} value={editReplyText} onChange={(e) => setEditReplyText(e.target.value)} />
                                    <div className="flex items-center gap-2">
                                      <Button size="sm" loading={editReplyBusy} disabled={!editReplyText.trim()} onClick={() => void submitReplyEdit(rep.id)}>
                                        Save
                                      </Button>
                                      <Button size="sm" variant="tertiary" onClick={() => setEditingReplyId(null)}>
                                        Cancel
                                      </Button>
                                    </div>
                                  </div>
                                ) : (
                                  <p className="mt-1 whitespace-pre-line text-charcoal-700">{rep.body}</p>
                                )}
                              </div>
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 text-xs">
                              {isReplyAuthor ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingReplyId(rep.id);
                                    setEditReplyText(rep.body);
                                  }}
                                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold text-charcoal-700 hover:bg-charcoal-200/60"
                                >
                                  <LuPencil className="h-3 w-3" aria-hidden /> Edit
                                </button>
                              ) : null}
                              {currentUserId ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyOpenFor(r.id);
                                    setReplyText(`@${rep.authorName} `);
                                  }}
                                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold text-charcoal-700 hover:bg-charcoal-200/60"
                                >
                                  <LuMessageSquare className="h-3 w-3" aria-hidden /> Reply
                                </button>
                              ) : null}
                              {canReportRep ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReportTarget({ kind: "reply", id: rep.id, snippet: rep.body });
                                    setReportReason("");
                                  }}
                                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold text-amber-800 hover:bg-amber-100"
                                >
                                  <LuFlag className="h-3 w-3" aria-hidden /> Report
                                </button>
                              ) : null}
                              {canDeleteRep ? (
                                <button
                                  type="button"
                                  disabled={busyId === rep.id}
                                  onClick={() => setDeleteTarget({ kind: "reply", id: rep.id, snippet: rep.body })}
                                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                                >
                                  <LuTrash2 className="h-3 w-3" aria-hidden /> Delete
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}

                {/* Inline reply composer */}
                {replyOpenFor === r.id ? (
                  <div className="ml-4 mt-3 space-y-2 border-l-2 border-brand-red/40 pl-4">
                    <Textarea
                      rows={2}
                      maxLength={1000}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={isAdmin ? "Reply as Admin..." : isOwner ? "Reply as Tour Host..." : "Write a reply..."}
                    />
                    <div className="flex items-center gap-2">
                      {isOwner ? <Badge tone="success">Replying as Tour Host</Badge> : isAdmin ? <Badge tone="brand">Replying as Admin</Badge> : null}
                      <Button size="sm" loading={replyBusy} disabled={!replyText.trim()} onClick={() => void submitReply(r.id)}>
                        Post reply
                      </Button>
                      <Button size="sm" variant="tertiary" onClick={() => setReplyOpenFor(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-charcoal-500">
          {reviewableBooking ? "Be the first to review your confirmed booking above!" : "Guests can rate their stay or tour once their booking is confirmed."}
        </p>
      )}

      {/* Delete confirmation modal */}
      {deleteTarget ? (
        <Modal
          open
          onClose={() => (busyId ? undefined : setDeleteTarget(null))}
          title={`Delete this ${deleteTarget.kind}?`}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="md" onClick={() => setDeleteTarget(null)} disabled={busyId !== null}>
                Cancel
              </Button>
              <Button size="md" loading={busyId === deleteTarget.id} onClick={() => void confirmDelete()}>
                Delete {deleteTarget.kind}
              </Button>
            </div>
          }
        >
          <div className="space-y-3 text-sm">
            <blockquote className="rounded-lg border-l-4 border-brand-red/40 bg-surface-soft px-3 py-2 text-charcoal-700">
              {deleteTarget.snippet}
            </blockquote>
            <p className="text-charcoal-600">
              {deleteTarget.kind === "review"
                ? "This will permanently remove the review and all replies under it. This action cannot be undone."
                : "This reply will be permanently removed. This action cannot be undone."}
            </p>
          </div>
        </Modal>
      ) : null}

      {/* Owner report modal */}
      {reportTarget ? (
        <Modal
          open
          onClose={() => setReportTarget(null)}
          title={`Report ${reportTarget.kind === "review" ? "review" : "reply"} to admin`}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="md" onClick={() => setReportTarget(null)} disabled={busyId !== null}>
                Cancel
              </Button>
              <Button size="md" loading={busyId !== null} onClick={() => void submitReport()}>
                Submit report
              </Button>
            </div>
          }
        >
          <div className="space-y-3 text-sm">
            <blockquote className="rounded-lg border-l-4 border-charcoal-200 bg-surface-soft px-3 py-2 text-charcoal-700">
              {reportTarget.snippet}
            </blockquote>
            <p className="text-xs text-charcoal-500">
              As the package owner, you cannot delete user comments directly. An admin will review this report and take action if needed.
            </p>
            <Field label="Reason for reporting" htmlFor="rep-reason" required>
              <Textarea
                id="rep-reason"
                rows={3}
                maxLength={500}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Spam, abusive language, false claim..."
              />
            </Field>
          </div>
        </Modal>
      ) : null}
    </Card>
  );
}
