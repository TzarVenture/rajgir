"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { adminCancelTourismBookingAction, markTourismRefundedAction } from "@/app/actions/tourism";
import { Badge, Button, Field, Modal, Notice, TextInput, Textarea } from "@/components/ui";
import type { ApiTourismAdminBooking, ApiTourismKind } from "@/lib/api";
import { BOOKING_STATUS, bookingDates, formatInr, kindLabel } from "@/lib/tourismPackages";
import { AdminTable, td } from "./shared";
import { BookingEditDialog, EMPTY_QUERY, ListToolbar, bookingsCsv, downloadCsv, matchesText, overlapsRange, type ListQuery } from "./TourismAdminExtras";

type StatusFilter = "ALL" | "REQUESTED" | "AWAITING_PAYMENT" | "CONFIRMED" | "CHECKED_IN" | "CANCELLED_BY_GUEST" | "CANCELLED_BY_PARTNER" | "CANCELLED_BY_ADMIN" | "OTHER";

type Dialog =
  | { kind: "editBooking"; booking: ApiTourismAdminBooking }
  | { kind: "cancel"; booking: ApiTourismAdminBooking }
  | { kind: "refund"; booking: ApiTourismAdminBooking }
  | null;

const OPEN = new Set(["REQUESTED", "AWAITING_PAYMENT", "CONFIRMED"]);

const pill = (active: boolean) =>
  `rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
    active ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
  }`;

function cancelledByText(by: ApiTourismAdminBooking["cancelledBy"]): string {
  if (by === "GUEST") return "Cancelled by guest";
  if (by === "PARTNER") return "Cancelled by partner";
  if (by === "ADMIN") return "Cancelled by admin";
  if (by === "SYSTEM") return "Expired automatically";
  return "";
}

/** Pure admin bookings management table (analytics live in Overview/Revenue/Analytics). */
export function AdminBookingsView({ bookings, error }: { bookings: ApiTourismAdminBooking[] | null; error: string | null }) {
  const router = useRouter();
  const rows = useMemo(() => bookings ?? [], [bookings]);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [kindFilter, setKindFilter] = useState<ApiTourismKind | "ALL">("ALL");
  const [partnerFilter, setPartnerFilter] = useState<string>("ALL");
  const [query, setQuery] = useState<ListQuery>(EMPTY_QUERY);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [text, setText] = useState("");
  const [text2, setText2] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const partners = useMemo(() => Array.from(new Set(rows.map((b) => b.partnerName))).sort((a, b) => a.localeCompare(b)), [rows]);

  const counts = useMemo(
    () => ({
      ALL: rows.length,
      REQUESTED: rows.filter((b) => b.status === "REQUESTED").length,
      AWAITING_PAYMENT: rows.filter((b) => b.status === "AWAITING_PAYMENT").length,
      CONFIRMED: rows.filter((b) => b.status === "CONFIRMED").length,
      CHECKED_IN: rows.filter((b) => b.status === "CHECKED_IN").length,
      CANCELLED_BY_GUEST: rows.filter((b) => b.status === "CANCELLED" && b.cancelledBy === "GUEST").length,
      CANCELLED_BY_PARTNER: rows.filter((b) => b.status === "CANCELLED" && b.cancelledBy === "PARTNER").length,
      CANCELLED_BY_ADMIN: rows.filter((b) => b.status === "CANCELLED" && b.cancelledBy === "ADMIN").length,
      OTHER: rows.filter((b) => b.status === "DECLINED" || b.status === "EXPIRED" || b.status === "NO_SHOW").length,
    }),
    [rows],
  );

  const shown = useMemo(() => {
    return rows.filter((b) => {
      if (statusFilter === "CANCELLED_BY_GUEST" && !(b.status === "CANCELLED" && b.cancelledBy === "GUEST")) return false;
      else if (statusFilter === "CANCELLED_BY_PARTNER" && !(b.status === "CANCELLED" && b.cancelledBy === "PARTNER")) return false;
      else if (statusFilter === "CANCELLED_BY_ADMIN" && !(b.status === "CANCELLED" && b.cancelledBy === "ADMIN")) return false;
      else if (statusFilter === "OTHER" && !(b.status === "DECLINED" || b.status === "EXPIRED" || b.status === "NO_SHOW")) return false;
      else if (
        statusFilter !== "ALL" &&
        statusFilter !== "CANCELLED_BY_GUEST" &&
        statusFilter !== "CANCELLED_BY_PARTNER" &&
        statusFilter !== "CANCELLED_BY_ADMIN" &&
        statusFilter !== "OTHER" &&
        b.status !== statusFilter
      )
        return false;
      if (kindFilter !== "ALL" && b.kind !== kindFilter) return false;
      if (partnerFilter !== "ALL" && b.partnerName !== partnerFilter) return false;
      return (
        matchesText(query.q, b.reference, b.packageTitle, b.partnerName, b.guestName, b.guestPhone, b.guestEmail, b.payment?.paymentId) &&
        overlapsRange(b.startDate, b.endDate, query.from, query.to)
      );
    });
  }, [rows, statusFilter, kindFilter, partnerFilter, query]);

  const openDialog = (d: Dialog) => {
    setText("");
    setText2("");
    setDialogError(null);
    setDialog(d);
  };

  const act = async (id: string, fn: () => Promise<{ success: boolean; error?: string }>, ok: string) => {
    setBusy(id);
    setMessage(null);
    setDialogError(null);
    const res = await fn();
    setBusy(null);
    if (!res.success) {
      setDialogError(res.error ?? "Something went wrong.");
      return;
    }
    setDialog(null);
    setMessage({ tone: "success", text: ok });
    router.refresh();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">Bookings</h1>
        <p className="mt-1 text-sm text-charcoal-600">
          Every tourism booking across all partners — active, completed, declined, expired, and cancelled by guest, partner, or admin.
        </p>
      </div>

      {error ? <Notice tone="warning">{error}</Notice> : null}
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}

      <ListToolbar
        id="ab"
        query={query}
        onChange={setQuery}
        placeholder="Reference, guest, phone, email, partner…"
        dateLabel="Stay"
        count={shown.length}
        total={rows.length}
        onExport={() => downloadCsv(`admin-tourism-bookings-${new Date().toISOString().slice(0, 10)}.csv`, bookingsCsv(shown))}
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <nav aria-label="Filter bookings by status" className="flex flex-wrap gap-2">
          {(
            [
              ["ALL", `All (${counts.ALL})`],
              ["REQUESTED", `Requested (${counts.REQUESTED})`],
              ["AWAITING_PAYMENT", `Awaiting payment (${counts.AWAITING_PAYMENT})`],
              ["CONFIRMED", `Confirmed (${counts.CONFIRMED})`],
              ["CHECKED_IN", `Checked in (${counts.CHECKED_IN})`],
              ["CANCELLED_BY_GUEST", `Guest cancelled (${counts.CANCELLED_BY_GUEST})`],
              ["CANCELLED_BY_PARTNER", `Partner cancelled (${counts.CANCELLED_BY_PARTNER})`],
              ["CANCELLED_BY_ADMIN", `Admin cancelled (${counts.CANCELLED_BY_ADMIN})`],
              ["OTHER", `Declined / Expired (${counts.OTHER})`],
            ] as [StatusFilter, string][]
          ).map(([val, label]) => (
            <button key={val} type="button" className={pill(statusFilter === val)} aria-pressed={statusFilter === val} onClick={() => setStatusFilter(val)}>
              {label}
            </button>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by category"
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as ApiTourismKind | "ALL")}
            className="h-10 rounded-lg border border-charcoal-300 bg-white px-3 text-sm"
          >
            <option value="ALL">All categories</option>
            <option value="STAY">Stay</option>
            <option value="PACKAGE">Package</option>
            <option value="TRANSPORT">Transport</option>
            <option value="TOUR">Tour</option>
            <option value="OTHER">Other</option>
          </select>
          <select
            aria-label="Filter by partner"
            value={partnerFilter}
            onChange={(e) => setPartnerFilter(e.target.value)}
            className="h-10 rounded-lg border border-charcoal-300 bg-white px-3 text-sm"
          >
            <option value="ALL">All partners</option>
            {partners.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>

      <AdminTable columns={["Booking", "Guest", "Dates", "Amount", "Status", "Actions"]} empty="No bookings match these filters." isEmpty={shown.length === 0} caption="All tourism bookings">
        {shown.map((b) => {
          const st = BOOKING_STATUS[b.status];
          const byLabel = b.status === "CANCELLED" || b.status === "EXPIRED" ? cancelledByText(b.cancelledBy) : "";
          return (
            <tr key={b.id}>
              <td className={`${td} max-w-xs`}>
                <p className="font-mono text-xs text-charcoal-500">{b.reference}</p>
                <p className="font-semibold text-charcoal-900">{b.packageTitle}</p>
                <p className="text-xs text-charcoal-500">
                  {b.partnerName} · {kindLabel(b.kind)}
                </p>
              </td>
              <td className={td}>
                <p className="font-semibold text-charcoal-900">{b.guestName}</p>
                <p className="text-xs text-charcoal-500">
                  {b.guestPhone} · {b.guestEmail}
                  {b.guestAccountDeleted ? " · account deleted" : ""}
                </p>
              </td>
              <td className={td}>
                <p className="text-sm">{bookingDates(b)}</p>
                <p className="text-xs text-charcoal-500">
                  {b.units} × {kindLabel(b.kind).toLowerCase()} · {b.guests} guest{b.guests === 1 ? "" : "s"}
                </p>
              </td>
              <td className={td}>
                <p className="font-semibold tabular-nums">{formatInr(b.totalInr)}</p>
                <p className="text-xs text-charcoal-500">
                  {b.payment ? (b.payment.status === "PAID" ? "Paid" : b.payment.status === "REFUND_DUE" ? "Refund due" : "Refunded") : b.status === "AWAITING_PAYMENT" ? "Pending payment" : "Unpaid"}
                </p>
              </td>
              <td className={td}>
                <div className="flex flex-wrap gap-1">
                  <Badge tone={st.tone}>{st.label}</Badge>
                  {b.refundStatus === "DUE" ? <Badge tone="error">Refund due</Badge> : null}
                  {b.refundStatus === "REFUNDED" ? <Badge tone="success">Refunded</Badge> : null}
                </div>
                {byLabel ? <p className="mt-1 text-xs font-medium text-charcoal-600">{byLabel}</p> : null}
                {b.cancelReason ? <p className="mt-0.5 max-w-[16rem] text-xs text-charcoal-500">{b.cancelReason}</p> : null}
              </td>
              <td className={td}>
                <div className="flex flex-wrap justify-end gap-2">
                  {b.refundStatus === "DUE" ? (
                    <Button size="sm" disabled={busy === b.id} onClick={() => openDialog({ kind: "refund", booking: b })}>
                      Mark refunded
                    </Button>
                  ) : null}
                  {OPEN.has(b.status) || b.status === "CHECKED_IN" ? (
                    <>
                      <Button size="sm" variant="secondary" disabled={busy === b.id} onClick={() => openDialog({ kind: "editBooking", booking: b })}>
                        Edit
                      </Button>
                      <Button size="sm" variant="tertiary" disabled={busy === b.id} onClick={() => openDialog({ kind: "cancel", booking: b })}>
                        Cancel
                      </Button>
                    </>
                  ) : null}
                </div>
              </td>
            </tr>
          );
        })}
      </AdminTable>

      {dialog?.kind === "editBooking" ? (
        <BookingEditDialog
          booking={dialog.booking}
          onClose={() => setDialog(null)}
          onDone={(msg) => {
            setDialog(null);
            setMessage({ tone: "success", text: msg });
            router.refresh();
          }}
        />
      ) : null}

      {dialog && dialog.kind !== "editBooking" ? (
        <Modal
          open
          onClose={() => setDialog(null)}
          title={dialog.kind === "cancel" ? `Cancel ${dialog.booking.reference}?` : `Record refund for ${dialog.booking.reference}`}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="md" onClick={() => setDialog(null)} disabled={busy !== null}>
                Back
              </Button>
              <Button
                size="md"
                loading={busy !== null}
                onClick={() => {
                  const note = text.trim();
                  const b = dialog.booking;
                  if (dialog.kind === "cancel") {
                    if (note.length < 3) return setDialogError("Give a reason; the guest and partner will see it.");
                    return void act(b.id, () => adminCancelTourismBookingAction(b.id, note), `Cancelled ${b.reference}.`);
                  }
                  if (note.length < 3) return setDialogError("Enter the refund reference (e.g. the Razorpay refund ID).");
                  return void act(b.id, () => markTourismRefundedAction(b.id, note, text2.trim() || undefined), `Refund recorded for ${b.reference}.`);
                }}
              >
                {dialog.kind === "cancel" ? "Cancel booking" : "Mark refunded"}
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            {dialog.kind === "cancel" ? (
              <p className="text-sm text-charcoal-700">
                {dialog.booking.status === "CONFIRMED" || dialog.booking.status === "CHECKED_IN"
                  ? `The guest paid ${formatInr(dialog.booking.totalInr)}. Cancelling marks a full refund as due; record it here once you have refunded them.`
                  : "Nothing has been paid. The guest and partner are told the booking was cancelled."}
              </p>
            ) : (
              <p className="text-sm text-charcoal-700">
                Refund {formatInr(dialog.booking.payment?.amountInr ?? dialog.booking.totalInr)} to {dialog.booking.guestName} in the Razorpay dashboard first
                {dialog.booking.payment?.paymentId ? ` (payment ${dialog.booking.payment.paymentId})` : ""}, then record it here.
              </p>
            )}
            <Field label={dialog.kind === "refund" ? "Refund reference" : "Reason (shown to guest and partner)"} htmlFor="ab-text" required>
              {dialog.kind === "refund" ? (
                <TextInput id="ab-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={80} placeholder="rfnd_..." />
              ) : (
                <Textarea id="ab-text" rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
              )}
            </Field>
            {dialog.kind === "refund" ? (
              <Field label="Internal note (optional)" htmlFor="ab-text2">
                <TextInput id="ab-text2" value={text2} onChange={(e) => setText2(e.target.value)} maxLength={300} />
              </Field>
            ) : null}
            {dialogError ? <Notice tone="error">{dialogError}</Notice> : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
