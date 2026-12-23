"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { LuCalendarCheck, LuCheck, LuDownload, LuSearch, LuUserX, LuX } from "react-icons/lu";
import {
  acceptTourismBookingAction,
  declineTourismBookingAction,
  markTourismArrivalAction,
  partnerCancelTourismBookingAction,
} from "@/app/actions/tourism";
import { Badge, Button, EmptyState, Field, Modal, Notice, TextInput, Textarea } from "@/components/ui";
import type { ApiTourismBookingStatus, ApiTourismPartnerBooking } from "@/lib/api";
import { BOOKING_STATUS, bookingDates, formatInr, formatInstant, kindLabel, matchesText, toCsv } from "@/lib/tourismPackages";

type Tab = "all" | "action" | "upcoming" | "cancelled";

const TABS: { key: Tab; label: string; statuses: ApiTourismBookingStatus[] | null }[] = [
  { key: "all", label: "All", statuses: null },
  { key: "action", label: "Needs your reply", statuses: ["REQUESTED"] },
  { key: "upcoming", label: "Accepted & confirmed", statuses: ["AWAITING_PAYMENT", "CONFIRMED"] },
  { key: "cancelled", label: "Cancelled & closed", statuses: ["CHECKED_IN", "NO_SHOW", "DECLINED", "CANCELLED", "EXPIRED"] },
];

type Dialog = { kind: "accept" | "decline" | "cancel"; booking: ApiTourismPartnerBooking } | null;

const todayIndia = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function cancelledByLabel(by: ApiTourismPartnerBooking["cancelledBy"]): string {
  if (by === "GUEST") return "Cancelled by guest";
  if (by === "PARTNER") return "Cancelled by you";
  if (by === "ADMIN") return "Cancelled by admin";
  if (by === "SYSTEM") return "Expired automatically";
  return "Cancelled";
}

/** Pure booking management view for tourism partners (analytics live on Overview). */
export function PartnerBookings({ bookings }: { bookings: ApiTourismPartnerBooking[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(bookings.some((b) => b.status === "REQUESTED") ? "action" : "all");
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const today = todayIndia();

  const counts = useMemo(
    () =>
      Object.fromEntries(
        TABS.map((t) => [t.key, t.statuses ? bookings.filter((b) => t.statuses!.includes(b.status)).length : bookings.length]),
      ) as Record<Tab, number>,
    [bookings],
  );
  const activeTab = TABS.find((t) => t.key === tab)!;
  const shown = bookings.filter(
    (b) =>
      (!activeTab.statuses || activeTab.statuses.includes(b.status)) &&
      matchesText(query, b.reference, b.packageTitle, b.guestName, b.guestEmail, b.guestPhone),
  );

  const exportCsv = () => {
    downloadCsv(
      `tourism-bookings-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv(
        ["Reference", "Status", "Cancelled By", "Reason", "Package", "Kind", "Guest", "Phone", "Email", "Dates", "Units", "Guests", "Total INR", "Created At"],
        shown.map((b) => [
          b.reference,
          b.status,
          b.cancelledBy ?? "",
          b.cancelReason ?? "",
          b.packageTitle,
          b.kind,
          b.guestName,
          b.guestPhone ?? "",
          b.guestEmail ?? "",
          bookingDates(b),
          b.units,
          b.guests,
          b.totalInr,
          b.createdAt,
        ]),
      ),
    );
  };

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

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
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
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative w-full sm:w-64">
            <span className="sr-only">Search bookings</span>
            <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400" aria-hidden />
            <TextInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ref, package, guest…" className="pl-9" />
          </label>
          <Button size="sm" variant="secondary" icon={LuDownload} onClick={exportCsv} disabled={shown.length === 0}>
            Export CSV
          </Button>
        </div>
      </div>

      {shown.length === 0 ? (
        <EmptyState
          icon={LuCalendarCheck}
          title={tab === "action" ? "No requests waiting" : "Nothing here yet"}
          description={tab === "action" ? "New booking requests from guests appear here. You'll also get a notification." : "Bookings move here as they progress."}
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
                </dl>

                {b.specialRequests ? (
                  <p className="mt-2 rounded-btn bg-surface-soft px-3 py-2 text-sm">
                    <strong>Guest&apos;s note:</strong> {b.specialRequests}
                  </p>
                ) : null}
                {b.partnerNote ? <p className="mt-2 text-sm text-charcoal-600">Your note: {b.partnerNote}</p> : null}
                {b.status === "CANCELLED" || b.status === "DECLINED" || b.status === "EXPIRED" ? (
                  <p className="mt-2 text-sm text-charcoal-600">
                    <strong>{b.status === "DECLINED" ? "Declined by you" : cancelledByLabel(b.cancelledBy)}</strong>
                    {b.cancelReason ? `: ${b.cancelReason}` : "."}
                  </p>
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
