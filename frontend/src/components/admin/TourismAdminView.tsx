"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  adminCancelTourismBookingAction,
  adminDeleteTourismPackageAction,
  adminUpdateTourismPackageAction,
  featureTourismPackageAction,
  markTourismRefundedAction,
  reviewTourismPackageAction,
} from "@/app/actions/tourism";
import { PackageEditor, inputOf } from "@/components/dashboard/tourism/PackageManager";
import { Badge, Button, Field, Modal, Notice, TextInput, Textarea } from "@/components/ui";
import type { ApiTourismAdminBooking, ApiTourismAdminPackage, ApiTourismAdminPartner, ApiTourismManagedReview, ApiTourismPackageStatus } from "@/lib/api";
import { BOOKING_STATUS, PACKAGE_STATUS, amenityLabel, bookingDates, formatDay, formatInr, kindLabel, priceLine, toCsv } from "@/lib/tourismPackages";
import { AdminTable, formatDateTime, td } from "./shared";
import {
  BookingEditDialog,
  EMPTY_QUERY,
  ListToolbar,
  ReviewsPanel,
  VerificationPanel,
  bookingsCsv,
  downloadCsv,
  matchesText,
  overlapsRange,
  type ListQuery,
} from "./TourismAdminExtras";

export type TourismAdminTab = "packages" | "bookings" | "verification" | "reviews" | "partners";
type Tab = TourismAdminTab;
type PackageFilter = "PENDING" | "APPROVED" | "OTHER" | "ALL";
type BookingFilter = "OPEN" | "REFUND" | "ALL";

type Dialog =
  | { kind: "reject" | "hide"; pkg: ApiTourismAdminPackage }
  | { kind: "detail"; pkg: ApiTourismAdminPackage }
  | { kind: "editPackage"; pkg: ApiTourismAdminPackage }
  | { kind: "editBooking"; booking: ApiTourismAdminBooking }
  | { kind: "cancel"; booking: ApiTourismAdminBooking }
  | { kind: "refund"; booking: ApiTourismAdminBooking }
  | null;

const OPEN = new Set(["REQUESTED", "AWAITING_PAYMENT", "CONFIRMED"]);

const pill = (active: boolean) =>
  `rounded-full border px-3.5 py-1.5 text-sm font-semibold ${active ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"}`;

/** Review queue for partner packages, plus oversight of all tourism bookings. */
export function TourismAdminView({
  initialTab,
  packages,
  bookings,
  error,
  partners,
  verifications = null,
  reviews = null,
}: {
  initialTab: Tab;
  packages: ApiTourismAdminPackage[] | null;
  bookings: ApiTourismAdminBooking[] | null;
  error: string | null;
  verifications?: ApiTourismAdminPartner[] | null;
  reviews?: ApiTourismManagedReview[] | null;
  /** The existing partner-applications section, rendered by the server. */
  partners: ReactNode;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [pkgFilter, setPkgFilter] = useState<PackageFilter>("PENDING");
  const [bookingFilter, setBookingFilter] = useState<BookingFilter>("OPEN");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [text, setText] = useState("");
  const [text2, setText2] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pkgQuery, setPkgQuery] = useState<ListQuery>(EMPTY_QUERY);
  const [bookingQuery, setBookingQuery] = useState<ListQuery>(EMPTY_QUERY);
  const verifyQueue = verifications?.filter((p) => p.verification.state === "REQUESTED").length ?? 0;
  const announce = (msg: { tone: "success" | "error"; text: string }) => {
    setMessage(msg);
    if (msg.tone === "success") router.refresh();
  };

  const pending = packages?.filter((p) => p.status === "PENDING").length ?? 0;
  const refundsDue = bookings?.filter((b) => b.refundStatus === "DUE").length ?? 0;

  const pkgMatches = (s: ApiTourismPackageStatus) =>
    pkgFilter === "ALL" || (pkgFilter === "OTHER" ? s !== "PENDING" && s !== "APPROVED" : s === pkgFilter);
  const shownPackages = (packages ?? []).filter(
    (p) =>
      pkgMatches(p.status) &&
      matchesText(pkgQuery.q, p.title, p.summary, p.partner.businessName, p.partner.location, p.partner.contactName, p.partner.contactEmail, p.partner.contactPhone) &&
      overlapsRange(p.availableFrom, p.availableTo, pkgQuery.from, pkgQuery.to),
  );
  const shownBookings = (bookings ?? []).filter(
    (b) =>
      (bookingFilter === "ALL" ? true : bookingFilter === "REFUND" ? b.refundStatus === "DUE" : OPEN.has(b.status)) &&
      matchesText(bookingQuery.q, b.reference, b.packageTitle, b.partnerName, b.guestName, b.guestPhone, b.guestEmail, b.payment?.paymentId) &&
      overlapsRange(b.startDate, b.endDate, bookingQuery.from, bookingQuery.to),
  );
  const exportPackages = () =>
    downloadCsv(
      "tourism-packages.csv",
      toCsv(
        ["Title", "Kind", "Status", "Featured", "Partner", "Location", "Price", "Per", "Runner discount %", "Capacity/date", "Available from", "Available to", "Amenities", "Bookings", "Submitted"],
        shownPackages.map((p) => [
          p.title,
          p.kind,
          p.status,
          p.featured ? "yes" : "no",
          p.partner.businessName,
          p.partner.location,
          p.priceInr,
          p.unitLabel,
          p.runnerDiscountPct,
          p.capacityPerDay,
          p.availableFrom,
          p.availableTo,
          (p.amenities ?? []).map(amenityLabel).join("; "),
          Object.values(p.bookingCounts).reduce((a, n) => a + (n ?? 0), 0),
          p.submittedAt ?? "",
        ]),
      ),
    );

  const act = async (id: string, fn: () => Promise<{ success: boolean; error?: string }>, ok: string, inDialog = false) => {
    setBusy(id);
    setMessage(null);
    setDialogError(null);
    const res = await fn();
    setBusy(null);
    if (!res.success) {
      if (inDialog) setDialogError(res.error ?? "Something went wrong.");
      else setMessage({ tone: "error", text: res.error ?? "Something went wrong." });
      return;
    }
    setDialog(null);
    setMessage({ tone: "success", text: ok });
    router.refresh();
  };

  const openDialog = (d: Dialog) => {
    setText("");
    setText2("");
    setDialogError(null);
    setDialog(d);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">Tourism</h1>
        <p className="mt-1 text-sm text-charcoal-600">
          Approve and correct partner packages, oversee and correct guest bookings and refunds, verify partner documents and moderate reviews.
        </p>
      </div>

      <div role="tablist" aria-label="Tourism sections" className="flex flex-wrap gap-2 border-b border-charcoal-200 pb-3">
        <button type="button" role="tab" aria-selected={tab === "packages"} className={pill(tab === "packages")} onClick={() => setTab("packages")}>
          Packages {pending ? <Badge tone="warning">{pending} to review</Badge> : null}
        </button>
        <button type="button" role="tab" aria-selected={tab === "bookings"} className={pill(tab === "bookings")} onClick={() => setTab("bookings")}>
          Bookings {refundsDue ? <Badge tone="error">{refundsDue} refund{refundsDue === 1 ? "" : "s"} due</Badge> : null}
        </button>
        <button type="button" role="tab" aria-selected={tab === "verification"} className={pill(tab === "verification")} onClick={() => setTab("verification")}>
          Verification {verifyQueue ? <Badge tone="warning">{verifyQueue} to check</Badge> : null}
        </button>
        <button type="button" role="tab" aria-selected={tab === "reviews"} className={pill(tab === "reviews")} onClick={() => setTab("reviews")}>
          Reviews
        </button>
        <button type="button" role="tab" aria-selected={tab === "partners"} className={pill(tab === "partners")} onClick={() => setTab("partners")}>
          Partner applications
        </button>
      </div>

      {error ? <Notice tone="warning">{error}</Notice> : null}
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}

      {/* Kept in the page (only hidden) so partner applications are part of the server-rendered HTML. */}
      <div hidden={tab !== "partners"}>{partners}</div>

      {tab === "partners" ? null : tab === "verification" ? (
        <VerificationPanel partners={verifications} onDone={announce} />
      ) : tab === "reviews" ? (
        <ReviewsPanel reviews={reviews} onDone={announce} />
      ) : tab === "packages" ? (
        <>
          <ListToolbar
            id="tp"
            query={pkgQuery}
            onChange={setPkgQuery}
            placeholder="Title, partner, contact…"
            dateLabel="Available"
            count={shownPackages.length}
            total={packages?.length ?? 0}
            onExport={exportPackages}
          />
          <nav aria-label="Filter packages" className="flex flex-wrap gap-2">
            {(
              [
                ["PENDING", "Waiting for review"],
                ["APPROVED", "Live"],
                ["OTHER", "Draft, rejected & hidden"],
                ["ALL", "All"],
              ] as [PackageFilter, string][]
            ).map(([value, label]) => (
              <button key={value} type="button" className={pill(pkgFilter === value)} aria-pressed={pkgFilter === value} onClick={() => setPkgFilter(value)}>
                {label}
              </button>
            ))}
          </nav>
          <AdminTable columns={["Package", "Partner", "Price & dates", "Status", ""]} empty="No packages here." isEmpty={shownPackages.length === 0} caption="Tourism packages">
            {shownPackages.map((p) => {
              const st = PACKAGE_STATUS[p.status];
              const isBusy = busy === p.id;
              return (
                <tr key={p.id}>
                  <td className={`${td} max-w-xs`}>
                    <button type="button" className="text-left font-semibold text-charcoal-900 hover:text-brand-red hover:underline" onClick={() => openDialog({ kind: "detail", pkg: p })}>
                      {p.title}
                    </button>
                    <p className="text-xs text-charcoal-500">{kindLabel(p.kind)}</p>
                  </td>
                  <td className={td}>
                    <p className="font-semibold text-charcoal-900">{p.partner.businessName}</p>
                    <p className="text-xs text-charcoal-500">
                      {p.partner.location}
                      {p.partner.status !== "approved" ? ` · partner ${p.partner.status}` : ""}
                      {p.partner.accountSuspended ? " · account suspended" : ""}
                    </p>
                  </td>
                  <td className={td}>
                    <p>{priceLine(p)}</p>
                    <p className="text-xs text-charcoal-500">
                      {formatDay(p.availableFrom)} – {formatDay(p.availableTo)} · {p.capacityPerDay}/date
                    </p>
                  </td>
                  <td className={td}>
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={st.tone}>{st.label}</Badge>
                      {p.featured ? <Badge tone="brand">Featured</Badge> : null}
                    </div>
                    {p.submittedAt && p.status === "PENDING" ? <p className="mt-1 text-xs text-charcoal-500">Sent {formatDateTime(p.submittedAt)}</p> : null}
                  </td>
                  <td className={td}>
                    <div className="flex flex-wrap justify-end gap-2">
                      {p.status === "PENDING" ? (
                        <>
                          <Button
                            size="sm"
                            loading={isBusy}
                            disabled={p.partner.status !== "approved"}
                            onClick={() => act(p.id, () => reviewTourismPackageAction(p.id, "approve"), `"${p.title}" is live.`)}
                          >
                            Approve
                          </Button>
                          <Button size="sm" variant="secondary" disabled={isBusy} onClick={() => openDialog({ kind: "reject", pkg: p })}>
                            Reject
                          </Button>
                        </>
                      ) : null}
                      {p.status === "APPROVED" ? (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={isBusy}
                            onClick={() => act(p.id, () => featureTourismPackageAction(p.id, !p.featured), p.featured ? "Removed from featured." : "Featured on the Tourism page.")}
                          >
                            {p.featured ? "Unfeature" : "Feature"}
                          </Button>
                          <Button size="sm" variant="tertiary" disabled={isBusy} onClick={() => openDialog({ kind: "hide", pkg: p })}>
                            Hide
                          </Button>
                        </>
                      ) : null}
                      <Button size="sm" variant="secondary" disabled={isBusy} onClick={() => openDialog({ kind: "editPackage", pkg: p })}>
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isBusy}
                        onClick={() => {
                          if (!window.confirm(`Delete "${p.title}" permanently?`)) return;
                          void act(p.id, () => adminDeleteTourismPackageAction(p.id), `Deleted "${p.title}".`);
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </AdminTable>
        </>
      ) : (
        <>
          <ListToolbar
            id="tb"
            query={bookingQuery}
            onChange={setBookingQuery}
            placeholder="Reference, guest, phone, partner, payment ID…"
            dateLabel="Stay"
            count={shownBookings.length}
            total={bookings?.length ?? 0}
            onExport={() => downloadCsv("tourism-bookings.csv", bookingsCsv(shownBookings))}
          />
          <nav aria-label="Filter bookings" className="flex flex-wrap gap-2">
            {(
              [
                ["OPEN", "Open"],
                ["REFUND", "Refund due"],
                ["ALL", "All"],
              ] as [BookingFilter, string][]
            ).map(([value, label]) => (
              <button key={value} type="button" className={pill(bookingFilter === value)} aria-pressed={bookingFilter === value} onClick={() => setBookingFilter(value)}>
                {label}
              </button>
            ))}
          </nav>
          <AdminTable columns={["Booking", "Guest", "Dates", "Amount", "Status", ""]} empty="No bookings here." isEmpty={shownBookings.length === 0} caption="Tourism bookings">
            {shownBookings.map((b) => {
              const st = BOOKING_STATUS[b.status];
              return (
                <tr key={b.id}>
                  <td className={`${td} max-w-xs`}>
                    <p className="font-mono text-xs text-charcoal-500">{b.reference}</p>
                    <p className="font-semibold text-charcoal-900">{b.packageTitle}</p>
                    <p className="text-xs text-charcoal-500">{b.partnerName}</p>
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
                    <p className="font-semibold">{formatInr(b.totalInr)}</p>
                    {b.payment ? (
                      <p className="text-xs text-charcoal-500">
                        {b.payment.status === "PAID" ? "Paid" : b.payment.status === "REFUND_DUE" ? "Refund due" : "Refunded"}
                        {b.payment.paymentId ? ` · ${b.payment.paymentId}` : ""}
                      </p>
                    ) : null}
                  </td>
                  <td className={td}>
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={st.tone}>{st.label}</Badge>
                      {b.refundStatus === "DUE" ? <Badge tone="error">Refund due</Badge> : null}
                      {b.refundStatus === "REFUNDED" ? <Badge tone="success">Refunded</Badge> : null}
                    </div>
                    {b.cancelReason ? <p className="mt-1 max-w-[16rem] text-xs text-charcoal-500">{b.cancelReason}</p> : null}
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
        </>
      )}

      {dialog?.kind === "detail" ? (
        <Modal open onClose={() => setDialog(null)} size="lg" title={dialog.pkg.title}>
          <div className="space-y-3 text-sm text-charcoal-700">
            {dialog.pkg.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={dialog.pkg.imageUrl} alt="" className="max-h-64 w-full rounded-btn object-cover" />
            ) : (
              <p className="text-charcoal-500">No photo.</p>
            )}
            <p className="font-semibold">{dialog.pkg.summary}</p>
            <p className="whitespace-pre-line">{dialog.pkg.description}</p>
            {dialog.pkg.includes.length ? (
              <ul className="list-disc pl-5">
                {dialog.pkg.includes.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            ) : null}
            <p>
              <strong>Price:</strong> {priceLine(dialog.pkg)}
              {dialog.pkg.runnerDiscountPct ? ` (${dialog.pkg.runnerDiscountPct}% runner discount)` : ""}
            </p>
            <p>
              <strong>Cancellation policy:</strong> {dialog.pkg.cancellationPolicy}
            </p>
            <p>
              <strong>Partner contact:</strong> {[dialog.pkg.partner.contactName, dialog.pkg.partner.contactPhone, dialog.pkg.partner.contactEmail].filter(Boolean).join(" · ") || "-"}
            </p>
            {dialog.pkg.adminNote ? (
              <p>
                <strong>Last note to partner:</strong> {dialog.pkg.adminNote}
              </p>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {dialog?.kind === "editPackage" ? (
        <PackageEditor
          staff
          isNew={false}
          live={dialog.pkg.status === "APPROVED"}
          initial={inputOf(dialog.pkg)}
          onClose={() => setDialog(null)}
          onSave={async (value, reason) => {
            const res = await adminUpdateTourismPackageAction(dialog.pkg.id, { ...value, reason });
            if (!res.success) return res.error ?? "We could not save this package.";
            setDialog(null);
            setMessage({ tone: "success", text: `"${value.title}" updated. The partner was notified.` });
            router.refresh();
            return null;
          }}
        />
      ) : null}

      {dialog?.kind === "editBooking" ? (
        <BookingEditDialog
          booking={dialog.booking}
          onClose={() => setDialog(null)}
          onDone={(text) => {
            setDialog(null);
            setMessage({ tone: "success", text });
            router.refresh();
          }}
        />
      ) : null}

      {dialog && dialog.kind !== "detail" && dialog.kind !== "editPackage" && dialog.kind !== "editBooking" ? (
        <Modal
          open
          onClose={() => setDialog(null)}
          title={
            "pkg" in dialog
              ? `${dialog.kind === "reject" ? "Reject" : "Hide"} "${dialog.pkg.title}"?`
              : dialog.kind === "cancel"
                ? `Cancel ${dialog.booking.reference}?`
                : `Record refund for ${dialog.booking.reference}`
          }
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
                  if ("pkg" in dialog) {
                    if (note.length < 3) return setDialogError("Tell the partner what to change.");
                    const p = dialog.pkg;
                    return void act(p.id, () => reviewTourismPackageAction(p.id, dialog.kind as "reject" | "hide", note), dialog.kind === "reject" ? "Sent back to the partner." : "Hidden from the Tourism page.", true);
                  }
                  const b = dialog.booking;
                  if (dialog.kind === "cancel") {
                    if (note.length < 3) return setDialogError("Give a reason; the guest and partner will see it.");
                    return void act(b.id, () => adminCancelTourismBookingAction(b.id, note), `Cancelled ${b.reference}.`, true);
                  }
                  if (note.length < 3) return setDialogError("Enter the refund reference (e.g. the Razorpay refund ID).");
                  return void act(b.id, () => markTourismRefundedAction(b.id, note, text2.trim() || undefined), `Refund recorded for ${b.reference}.`, true);
                }}
              >
                {dialog.kind === "reject" ? "Reject" : dialog.kind === "hide" ? "Hide package" : dialog.kind === "cancel" ? "Cancel booking" : "Mark refunded"}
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
            ) : null}
            {dialog.kind === "refund" ? (
              <p className="text-sm text-charcoal-700">
                Refund {formatInr(dialog.booking.payment?.amountInr ?? dialog.booking.totalInr)} to {dialog.booking.guestName} in the Razorpay dashboard first
                {dialog.booking.payment?.paymentId ? ` (payment ${dialog.booking.payment.paymentId})` : ""}, then record it here.
              </p>
            ) : null}
            {dialog.kind === "hide" ? <p className="text-sm text-charcoal-700">It disappears from the Tourism page. Existing bookings are not affected.</p> : null}
            <Field
              label={dialog.kind === "refund" ? "Refund reference" : dialog.kind === "cancel" ? "Reason (shown to guest and partner)" : "Note to the partner"}
              htmlFor="ta-text"
              required
            >
              {dialog.kind === "refund" ? (
                <TextInput id="ta-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={80} placeholder="rfnd_..." />
              ) : (
                <Textarea id="ta-text" rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
              )}
            </Field>
            {dialog.kind === "refund" ? (
              <Field label="Internal note (optional)" htmlFor="ta-text2">
                <TextInput id="ta-text2" value={text2} onChange={(e) => setText2(e.target.value)} maxLength={300} />
              </Field>
            ) : null}
            {dialogError ? <Notice tone="error">{dialogError}</Notice> : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
