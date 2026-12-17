"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { LuCalendarCheck, LuCheck, LuUserX, LuX } from "react-icons/lu";
import {
  acceptTourismBookingAction,
  declineTourismBookingAction,
  markTourismArrivalAction,
  partnerCancelTourismBookingAction,
} from "@/app/actions/tourism";
import { Badge, Button, EmptyState, Field, Modal, Notice, Textarea } from "@/components/ui";
import type { ApiTourismBookingStatus, ApiTourismPartnerBooking } from "@/lib/api";
import { BOOKING_STATUS, bookingDates, formatInr, formatInstant, kindLabel } from "@/lib/tourismPackages";

type Tab = "action" | "upcoming" | "past";

const TABS: { key: Tab; label: string; statuses: ApiTourismBookingStatus[] }[] = [
  { key: "action", label: "Needs your reply", statuses: ["REQUESTED"] },
  { key: "upcoming", label: "Accepted & confirmed", statuses: ["AWAITING_PAYMENT", "CONFIRMED"] },
  { key: "past", label: "Past & closed", statuses: ["CHECKED_IN", "NO_SHOW", "DECLINED", "CANCELLED", "EXPIRED"] },
];

type Dialog = { kind: "accept" | "decline" | "cancel"; booking: ApiTourismPartnerBooking } | null;

/** Today's date in India as 'YYYY-MM-DD'. */
const todayIndia = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

export function PartnerBookings({ bookings }: { bookings: ApiTourismPartnerBooking[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(bookings.some((b) => b.status === "REQUESTED") ? "action" : "upcoming");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const today = todayIndia();

  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.key, bookings.filter((b) => t.statuses.includes(b.status)).length])) as Record<Tab, number>, [bookings]);
  const shown = bookings.filter((b) => TABS.find((t) => t.key === tab)!.statuses.includes(b.status));

  const open = (kind: "accept" | "decline" | "cancel", booking: ApiTourismPartnerBooking) => {
    setText("");
    setError(null);
    setDialog({ kind, booking });
  };

  const finish = (res: { success: boolean; error?: string }, ok: string) => {
    if (!res.success) {
      setError(res.error ?? "Something went wrong.");
      return false;
    }
    setMessage(ok);
    router.refresh();
    return true;
  };

  const confirmDialog = async () => {
    if (!dialog) return;
    const { kind, booking } = dialog;
    const note = text.trim();
    if (kind !== "accept" && note.length < 3) {
      setError("Please give the guest a short reason.");
      return;
    }
    setBusy(booking.id);
    setError(null);
    const res =
      kind === "accept"
        ? await acceptTourismBookingAction(booking.id, note || undefined)
        : kind === "decline"
          ? await declineTourismBookingAction(booking.id, note)
          : await partnerCancelTourismBookingAction(booking.id, note);
    setBusy(null);
    const ok =
      kind === "accept"
        ? booking.totalInr > 0
          ? `Accepted ${booking.reference}. The guest has been asked to pay.`
          : `Accepted ${booking.reference}. It is confirmed.`
        : kind === "decline"
          ? `Declined ${booking.reference}.`
          : `Cancelled ${booking.reference}. The organisers will refund the guest in full.`;
    if (finish(res, ok)) setDialog(null);
  };

  const arrival = async (b: ApiTourismPartnerBooking, outcome: "CHECKED_IN" | "NO_SHOW") => {
    if (outcome === "NO_SHOW" && !window.confirm(`Mark ${b.reference} (${b.guestName}) as a no-show?`)) return;
    setBusy(b.id);
    setMessage(null);
    const res = await markTourismArrivalAction(b.id, outcome);
    setBusy(null);
    if (!res.success) setMessage(res.error ?? "Something went wrong.");
    else finish(res, outcome === "CHECKED_IN" ? `${b.guestName} checked in.` : `${b.reference} marked as a no-show.`);
  };

  return (
    <div className="space-y-4">
      {message ? <Notice tone="info">{message}</Notice> : null}

      <div role="tablist" aria-label="Booking groups" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition ${
              tab === t.key ? "border-brand-red bg-brand-red text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-brand-red"
            }`}
          >
            {t.label} <span className="opacity-80">({counts[t.key]})</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <EmptyState
          icon={LuCalendarCheck}
          title={tab === "action" ? "No requests waiting" : "Nothing here yet"}
          description={tab === "action" ? "New booking requests from runners, volunteers and visitors appear here. You'll also get a notification." : "Bookings move here as they progress."}
        />
      ) : (
        <div className="space-y-3">
          {shown.map((b) => {
            const st = BOOKING_STATUS[b.status];
            const started = b.startDate <= today;
            return (
              <article key={b.id} className="rounded-card border border-charcoal-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={st.tone}>{st.label}</Badge>
                      <Badge tone="heritage">{kindLabel(b.kind)}</Badge>
                      <span className="font-mono text-xs text-charcoal-500">{b.reference}</span>
                    </div>
                    <h3 className="mt-1.5 text-base font-bold">{b.packageTitle}</h3>
                    <p className="text-sm text-charcoal-700">{bookingDates(b)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-bold">{formatInr(b.totalInr)}</p>
                    <p className="text-xs text-charcoal-500">
                      {b.units} × {formatInr(b.unitPriceInr)}
                      {b.discountPct ? ` · ${b.discountPct}% runner discount` : ""}
                    </p>
                  </div>
                </div>

                <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="inline font-semibold">Guest: </dt>
                    <dd className="inline">
                      {b.guestName} · {b.guests} guest{b.guests === 1 ? "" : "s"}
                    </dd>
                  </div>
                  {b.guestPhone || b.guestEmail ? (
                    <div>
                      <dt className="inline font-semibold">Contact: </dt>
                      <dd className="inline">
                        {b.guestPhone ? <a href={`tel:${b.guestPhone}`} className="text-brand-red hover:underline">{b.guestPhone}</a> : null}
                        {b.guestPhone && b.guestEmail ? " · " : null}
                        {b.guestEmail ? <a href={`mailto:${b.guestEmail}`} className="text-brand-red hover:underline">{b.guestEmail}</a> : null}
                      </dd>
                    </div>
                  ) : (
                    <div className="text-charcoal-500">Contact details are shared once you accept.</div>
                  )}
                  {b.status === "REQUESTED" && b.respondBy ? (
                    <div>
                      <dt className="inline font-semibold">Reply by: </dt>
                      <dd className="inline">{formatInstant(b.respondBy)}</dd>
                    </div>
                  ) : null}
                  {b.status === "AWAITING_PAYMENT" && b.payBy ? (
                    <div>
                      <dt className="inline font-semibold">Guest pays by: </dt>
                      <dd className="inline">{formatInstant(b.payBy)}</dd>
                    </div>
                  ) : null}
                  {b.paidAt ? (
                    <div>
                      <dt className="inline font-semibold">Paid: </dt>
                      <dd className="inline">{formatInstant(b.paidAt)}</dd>
                    </div>
                  ) : null}
                </dl>

                {b.specialRequests ? (
                  <p className="mt-2 rounded-btn bg-surface-soft px-3 py-2 text-sm">
                    <strong>Guest&apos;s note:</strong> {b.specialRequests}
                  </p>
                ) : null}
                {b.partnerNote ? <p className="mt-2 text-sm text-charcoal-600">Your note: {b.partnerNote}</p> : null}
                {b.cancelReason ? (
                  <p className="mt-2 text-sm text-charcoal-600">
                    {b.status === "DECLINED" ? "Declined" : "Cancelled"}
                    {b.cancelledBy ? ` by ${b.cancelledBy.toLowerCase()}` : ""}: {b.cancelReason}
                  </p>
                ) : null}
                {b.refundStatus ? (
                  <p className="mt-1 text-xs text-charcoal-500">Refund {b.refundStatus === "DUE" ? "due from the organisers" : "completed"}.</p>
                ) : null}

                <div className="mt-3 flex flex-wrap gap-2">
                  {b.status === "REQUESTED" ? (
                    <>
                      <Button size="sm" icon={LuCheck} disabled={busy === b.id} onClick={() => open("accept", b)}>
                        Accept
                      </Button>
                      <Button size="sm" variant="secondary" icon={LuX} disabled={busy === b.id} onClick={() => open("decline", b)}>
                        Decline
                      </Button>
                    </>
                  ) : null}
                  {b.status === "CONFIRMED" && started ? (
                    <>
                      <Button size="sm" icon={LuCalendarCheck} loading={busy === b.id} onClick={() => arrival(b, "CHECKED_IN")}>
                        Mark checked in
                      </Button>
                      <Button size="sm" variant="secondary" icon={LuUserX} disabled={busy === b.id} onClick={() => arrival(b, "NO_SHOW")}>
                        No-show
                      </Button>
                    </>
                  ) : null}
                  {b.status === "AWAITING_PAYMENT" ? (
                    <Button size="sm" variant="tertiary" disabled={busy === b.id} onClick={() => open("decline", b)}>
                      Withdraw acceptance
                    </Button>
                  ) : null}
                  {b.status === "CONFIRMED" ? (
                    <Button size="sm" variant="tertiary" disabled={busy === b.id} onClick={() => open("cancel", b)}>
                      Cancel booking
                    </Button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {dialog ? (
        <Modal
          open
          onClose={() => setDialog(null)}
          title={dialog.kind === "accept" ? `Accept ${dialog.booking.reference}?` : dialog.kind === "decline" ? `Decline ${dialog.booking.reference}?` : `Cancel ${dialog.booking.reference}?`}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="md" onClick={() => setDialog(null)} disabled={busy !== null}>
                Back
              </Button>
              <Button size="md" onClick={confirmDialog} loading={busy !== null}>
                {dialog.kind === "accept" ? "Accept request" : dialog.kind === "decline" ? "Decline request" : "Cancel booking"}
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-charcoal-700">
              {dialog.kind === "accept"
                ? dialog.booking.totalInr > 0
                  ? `${dialog.booking.guestName} will be asked to pay ${formatInr(dialog.booking.totalInr)} within 24 hours. The booking is confirmed once paid.`
                  : "This booking is free, so accepting confirms it straight away."
                : dialog.kind === "decline"
                  ? "The guest is told you cannot take this booking, with your reason. Nothing has been charged."
                  : "The guest has paid. Cancelling gives them a full refund, handled by the organisers. Please only cancel if you truly cannot host them."}
            </p>
            <Field label={dialog.kind === "accept" ? "Note for the guest (optional)" : "Reason (shown to the guest)"} htmlFor="tb-note" required={dialog.kind !== "accept"}>
              <Textarea
                id="tb-note"
                rows={3}
                maxLength={500}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={dialog.kind === "accept" ? "Check-in from 12 pm. We'll pick you up at Rajgir station." : "Sorry, we're fully booked on those dates."}
              />
            </Field>
            {error ? <Notice tone="error">{error}</Notice> : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
