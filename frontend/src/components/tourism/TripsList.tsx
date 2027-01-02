"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuCreditCard, LuExternalLink, LuFileText, LuMail, LuMapPin, LuPhone, LuStar, LuX } from "react-icons/lu";
import { cancelMyTourismBookingAction, confirmTourismPaymentAction, reviewTourismBookingAction, startTourismPaymentAction } from "@/app/actions/tourism";
import { Badge, Button, Modal, Notice, Textarea } from "@/components/ui";
import type { ApiTourismGuestBooking } from "@/lib/api";
import { buildCheckoutOptions } from "@/lib/payments";
import { loadRazorpayCheckout } from "@/lib/razorpayCheckout";
import { BOOKING_STATUS, bookingDates, formatInr, formatInstant, googleMapsHref, guestNextStep, kindLabel, stars } from "@/lib/tourismPackages";
import { ReviewConversation } from "./ReviewConversation";

/**
 * The guest's bookings. Accepted requests are paid here through Razorpay Checkout; the server decides the amount and
 * verifies the payment. A payment that could not be used comes back as REFUND_DUE (refunded by the organisers).
 */
export function TripsList({ bookings }: { bookings: ApiTourismGuestBooking[] }) {
  const router = useRouter();
  const [payingId, setPayingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "warning" | "error"; title: string; text: string } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<ApiTourismGuestBooking | null>(null);
  const busy = useRef(false);

  const reset = () => {
    busy.current = false;
    setPayingId(null);
  };

  const pay = async (b: ApiTourismGuestBooking) => {
    if (busy.current) return;
    busy.current = true;
    setNotice(null);
    setPayingId(b.id);
    try {
      const started = await startTourismPaymentAction(b.id);
      if (!started.success || !started.data) {
        setNotice({ tone: "error", title: "Payment could not start", text: started.error ?? "Please try again." });
        reset();
        router.refresh();
        return;
      }
      if (!(await loadRazorpayCheckout()) || !window.Razorpay) {
        setNotice({ tone: "error", title: "Checkout could not open", text: "Check your connection or ad blocker and try again." });
        reset();
        return;
      }
      const order = started.data;
      const rzp = new window.Razorpay(
        buildCheckoutOptions(
          { ...order, description: `Booking ${order.reference}` },
          {
            onSuccess: async (response) => {
              const confirmed = await confirmTourismPaymentAction(response);
              reset();
              if (!confirmed.success || !confirmed.data) {
                setNotice({
                  tone: "warning",
                  title: "Payment received, confirmation pending",
                  text: `${confirmed.error ?? "We could not confirm it yet."} If money was deducted, it is confirmed automatically within a few minutes.`,
                });
              } else if (confirmed.data.status === "CONFIRMED") {
                setNotice({ tone: "success", title: "Booking confirmed", text: `${order.reference} is paid and confirmed. The partner's contact details are below.` });
              } else {
                setNotice({ tone: "warning", title: "Payment will be refunded", text: confirmed.data.message ?? "This booking could not be confirmed; you will be refunded in full." });
              }
              router.refresh();
            },
            onDismiss: reset,
          },
        ),
      );
      rzp.on("payment.failed", (evt) => {
        reset();
        setNotice({ tone: "error", title: "Payment failed", text: evt.error?.description ?? "Please try again." });
      });
      rzp.open();
    } catch {
      reset();
      setNotice({ tone: "error", title: "Payment could not start", text: "Please try again." });
    }
  };

  return (
    <div className="space-y-4">
      {notice ? (
        <Notice tone={notice.tone} title={notice.title}>
          {notice.text}
        </Notice>
      ) : null}

      {bookings.map((b) => {
        const st = BOOKING_STATUS[b.status];
        const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
        const cancellable = b.status === "REQUESTED" || b.status === "AWAITING_PAYMENT" || (b.status === "CONFIRMED" && b.startDate > today);
        const directionsHref = googleMapsHref(b.mapsUrl, b.mapPin);
        return (
          <article key={b.id} className="overflow-hidden rounded-card border border-charcoal-200 bg-white">
            <div className="flex flex-col gap-4 p-4 sm:flex-row sm:p-5">
              {b.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={b.imageUrl} alt="" className="h-28 w-full rounded-btn object-cover sm:h-24 sm:w-36" />
              ) : null}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={st.tone}>{st.label}</Badge>
                  <Badge tone="heritage">{kindLabel(b.kind)}</Badge>
                  <span className="text-xs font-semibold text-charcoal-500">Ref {b.reference}</span>
                </div>
                <h2 className="mt-2 text-lg font-bold leading-snug">
                  {b.packageId ? (
                    <Link href={`/tourism/${b.packageId}`} className="hover:text-brand-red">
                      {b.packageTitle}
                    </Link>
                  ) : (
                    b.packageTitle
                  )}
                </h2>
                <p className="mt-0.5 flex items-center gap-1 text-sm text-charcoal-600">
                  <LuMapPin className="h-3.5 w-3.5 shrink-0" aria-hidden /> {b.partnerName}
                  {b.location ? ` · ${b.location}` : ""}
                </p>
                <p className="mt-2 text-sm font-semibold text-charcoal-800">{bookingDates(b)}</p>
                <p className="text-sm text-charcoal-600">
                  {b.units} {b.kind === "STAY" ? "room" : b.kind === "PACKAGE" ? "person" : "seat"}
                  {b.units === 1 ? "" : "s"}
                  {b.kind === "STAY" ? ` · ${b.guests} guest${b.guests === 1 ? "" : "s"}` : ""} · <strong>{formatInr(b.totalInr)}</strong>
                  {b.discountPct > 0 ? <span className="text-emerald-700"> (incl. {b.discountPct}% runner discount)</span> : null}
                </p>
              </div>
            </div>

            <div className="space-y-3 border-t border-charcoal-100 bg-surface-soft px-4 py-3 text-sm sm:px-5">
              <p className="text-charcoal-700">{guestNextStep(b.status)}</p>
              {b.status === "REQUESTED" && b.respondBy ? <p className="text-xs text-charcoal-500">Partner answers by {formatInstant(b.respondBy)}.</p> : null}
              {b.partnerNote ? (
                <p className="text-xs text-charcoal-600">
                  <strong>Message from {b.partnerName}:</strong> {b.partnerNote}
                </p>
              ) : null}
              {b.status === "CANCELLED" || b.status === "DECLINED" || b.status === "EXPIRED" ? (
                <p className="text-xs text-charcoal-600">
                  <strong>
                    {b.status === "DECLINED"
                      ? `Declined by ${b.partnerName}`
                      : b.cancelledBy === "GUEST"
                        ? "Cancelled by you"
                        : b.cancelledBy === "PARTNER"
                          ? `Cancelled by ${b.partnerName}`
                          : b.cancelledBy === "ADMIN"
                            ? "Cancelled by admin"
                            : "Expired automatically"}
                  </strong>
                  {b.cancelReason ? `: ${b.cancelReason}` : "."}
                </p>
              ) : null}
              {b.refundStatus === "DUE" ? (
                <Notice tone="warning">A refund is being processed by the organisers. Banks take 5–7 working days once it is sent.</Notice>
              ) : null}
              {b.refundStatus === "REFUNDED" ? (
                <Notice tone="success">Refunded{b.payment?.refundReference ? ` (ref ${b.payment.refundReference})` : ""}.</Notice>
              ) : null}

              {b.partnerContact ? (
                <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-btn bg-white p-3 text-sm">
                  <span className="font-semibold">{b.partnerContact.name}</span>
                  {b.partnerContact.phone ? (
                    <a href={`tel:${b.partnerContact.phone}`} className="inline-flex items-center gap-1 text-brand-red hover:underline">
                      <LuPhone className="h-3.5 w-3.5" aria-hidden /> {b.partnerContact.phone}
                    </a>
                  ) : null}
                  {b.partnerContact.email ? (
                    <a href={`mailto:${b.partnerContact.email}`} className="inline-flex items-center gap-1 text-brand-red hover:underline">
                      <LuMail className="h-3.5 w-3.5" aria-hidden /> {b.partnerContact.email}
                    </a>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                {b.status === "AWAITING_PAYMENT" ? (
                  <>
                    <Button size="md" icon={LuCreditCard} loading={payingId === b.id} disabled={Boolean(payingId) && payingId !== b.id} onClick={() => pay(b)}>
                      Pay {formatInr(b.totalInr)}
                    </Button>
                    {b.payBy ? <span className="text-xs font-semibold text-amber-700">Pay by {formatInstant(b.payBy)}</span> : null}
                  </>
                ) : null}
                {b.hasVoucher || b.payment ? (
                  <Link
                    href={`/trips/${b.id}/voucher`}
                    className="inline-flex items-center gap-1.5 rounded-btn border border-charcoal-200 bg-white px-3 py-1.5 text-xs font-semibold text-charcoal-800 hover:border-brand-red hover:text-brand-red"
                  >
                    <LuFileText className="h-4 w-4" aria-hidden /> {b.hasVoucher ? "Voucher & receipt" : "Payment receipt"}
                  </Link>
                ) : null}
                {directionsHref ? (
                  <a
                    href={directionsHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-btn border border-charcoal-200 bg-white px-3 py-1.5 text-xs font-semibold text-charcoal-800 hover:border-brand-red hover:text-brand-red"
                  >
                    <LuMapPin className="h-4 w-4 text-brand-red" aria-hidden /> Get directions
                    <LuExternalLink className="h-3 w-3" aria-hidden />
                  </a>
                ) : null}
                {b.status === "CONFIRMED" || b.status === "CHECKED_IN" || b.status === "NO_SHOW" ? (
                  <Link
                    href={`/contact?subject=${encodeURIComponent(`Problem with tourism booking ${b.reference}`)}`}
                    className="inline-flex items-center gap-1.5 rounded-btn border border-charcoal-200 bg-white px-3 py-1.5 text-xs font-semibold text-charcoal-700 hover:border-amber-500 hover:text-amber-700"
                  >
                    Report a problem
                  </Link>
                ) : null}
                {cancellable ? (
                  <Button size="sm" variant="tertiary" icon={LuX} onClick={() => setCancelTarget(b)}>
                    Cancel {b.status === "CONFIRMED" ? "booking" : "request"}
                  </Button>
                ) : null}
              </div>
              {b.canReview || b.review ? <ReviewBox booking={b} onSaved={() => router.refresh()} /> : null}
              {b.status === "CONFIRMED" && b.cancellationPolicy ? (
                <details className="text-xs text-charcoal-500">
                  <summary className="cursor-pointer font-semibold">Cancellation policy</summary>
                  <p className="mt-1 whitespace-pre-line">{b.cancellationPolicy}</p>
                </details>
              ) : null}
            </div>
          </article>
        );
      })}

      <CancelDialog
        booking={cancelTarget}
        onClose={() => setCancelTarget(null)}
        onDone={(refund) => {
          setCancelTarget(null);
          setNotice({
            tone: "success",
            title: "Cancelled",
            text: refund ? "Your booking is cancelled. The organisers will refund you as per the cancellation policy." : "Your request is cancelled. Nothing was charged.",
          });
          router.refresh();
        }}
      />
    </div>
  );
}

function CancelDialog({ booking, onClose, onDone }: { booking: ApiTourismGuestBooking | null; onClose: () => void; onDone: (refund: boolean) => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!booking) return null;
  const paid = booking.status === "CONFIRMED";

  const confirm = async () => {
    setBusy(true);
    setError(null);
    const res = await cancelMyTourismBookingAction(booking.id, reason);
    setBusy(false);
    if (!res.success) {
      setError(res.error ?? "We could not cancel this booking.");
      return;
    }
    setReason("");
    onDone(Boolean(res.data?.refundDue));
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={paid ? "Cancel this booking?" : "Cancel this request?"}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="md" onClick={onClose} disabled={busy}>
            Keep it
          </Button>
          <Button size="md" onClick={confirm} loading={busy}>
            Yes, cancel
          </Button>
        </div>
      }
    >
      <p className="text-sm text-charcoal-700">
        {booking.packageTitle} · Ref {booking.reference}
      </p>
      {paid ? (
        <Notice tone="warning" className="mt-3">
          This booking is paid. The refund follows the partner&apos;s cancellation policy and is sent by the organisers.
        </Notice>
      ) : null}
      <label htmlFor="cancel-reason" className="mt-4 block text-sm font-semibold">
        Reason (optional)
      </label>
      <Textarea id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} />
      {error ? (
        <Notice tone="error" className="mt-3">
          {error}
        </Notice>
      ) : null}
    </Modal>
  );
}

/** Rate a stay or tour after it has happened. Sending again changes the review (unless the organisers removed it). */
function ReviewBox({ booking, onSaved }: { booking: ApiTourismGuestBooking; onSaved: () => void }) {
  const existing = booking.review ?? null;
  const [editing, setEditing] = useState(!existing);
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [comment, setComment] = useState(existing?.comment ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (existing && !editing) {
    return (
      <div className="rounded-btn bg-white p-3">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">Your review</span>
          <span className="tracking-wider text-[#C78A12]" aria-label={`${existing.rating} out of 5`}>
            {stars(existing.rating)}
          </span>
          {existing.hidden ? <Badge tone="neutral">Removed by the organisers</Badge> : null}
        </p>
        {existing.comment ? <p className="mt-1 text-sm text-charcoal-700">{existing.comment}</p> : null}
        {existing.hidden && existing.hiddenReason ? <p className="mt-1 text-xs text-charcoal-500">Reason: {existing.hiddenReason}</p> : null}
        {/* The same conversation as on the offer page: the guest can answer the host here too. */}
        {existing.userId ? (
          <ReviewConversation review={existing} viewer={{ id: existing.userId, role: null }} closed={existing.hidden} reviewActions={!existing.hidden} />
        ) : null}
        {booking.canReview && !existing.hidden ? (
          <Button size="sm" variant="tertiary" onClick={() => setEditing(true)} className="mt-1">
            Edit review
          </Button>
        ) : null}
      </div>
    );
  }

  const save = async () => {
    if (rating < 1) {
      setError("Choose a rating from 1 to 5 stars.");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await reviewTourismBookingAction(booking.id, rating, comment);
    setBusy(false);
    if (!res.success) {
      setError(res.error ?? "We could not save your review.");
      return;
    }
    setEditing(false);
    onSaved();
  };

  return (
    <div className="rounded-btn bg-white p-3">
      <fieldset>
        <legend className="text-sm font-semibold">How was it? Rate {booking.packageTitle}</legend>
        <div className="mt-1 flex gap-1" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} star${n === 1 ? "" : "s"}`}
              onClick={() => setRating(n)}
              className="rounded p-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-red"
            >
              <LuStar className={`h-6 w-6 ${n <= rating ? "fill-[#E8A317] text-[#C78A12]" : "text-charcoal-300"}`} aria-hidden />
            </button>
          ))}
        </div>
      </fieldset>
      <label htmlFor={`review-${booking.id}`} className="mt-2 block text-xs font-semibold text-charcoal-600">
        Comment (optional, shown publicly with your first name)
      </label>
      <Textarea id={`review-${booking.id}`} value={comment} onChange={(e) => setComment(e.target.value)} rows={2} maxLength={1000} />
      {error ? (
        <Notice tone="error" className="mt-2">
          {error}
        </Notice>
      ) : null}
      <div className="mt-2 flex gap-2">
        <Button size="sm" onClick={save} loading={busy}>
          {existing ? "Save changes" : "Post review"}
        </Button>
        {existing ? (
          <Button size="sm" variant="tertiary" onClick={() => setEditing(false)} disabled={busy}>
            Cancel
          </Button>
        ) : null}
      </div>
    </div>
  );
}
