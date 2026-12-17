"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuCreditCard, LuMail, LuMapPin, LuPhone, LuX } from "react-icons/lu";
import { cancelMyTourismBookingAction, confirmTourismPaymentAction, startTourismPaymentAction } from "@/app/actions/tourism";
import { Badge, Button, Modal, Notice, Textarea } from "@/components/ui";
import type { ApiTourismGuestBooking } from "@/lib/api";
import { buildCheckoutOptions } from "@/lib/payments";
import { loadRazorpayCheckout } from "@/lib/razorpayCheckout";
import { BOOKING_STATUS, bookingDates, formatInr, formatInstant, guestNextStep, kindLabel } from "@/lib/tourismPackages";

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
          { ...order, registrationNumber: `Booking ${order.reference}` },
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
              {b.cancelReason && b.status === "CANCELLED" ? <p className="text-xs text-charcoal-600">Reason: {b.cancelReason}</p> : null}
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
                {cancellable ? (
                  <Button size="sm" variant="tertiary" icon={LuX} onClick={() => setCancelTarget(b)}>
                    Cancel {b.status === "CONFIRMED" ? "booking" : "request"}
                  </Button>
                ) : null}
              </div>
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
