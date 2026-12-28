"use client";

import { useState } from "react";
import { LuDownload, LuExternalLink, LuSearch } from "react-icons/lu";
import {
  adminEditTourismBookingAction,
  adminResolveReportAction,
  adminSetTourismReviewHiddenAction,
  adminVerifyTourismPartnerAction,
} from "@/app/actions/tourism";
import { Badge, Button, Field, Modal, Notice, TextInput, Textarea } from "@/components/ui";
import { ReviewConversation } from "@/components/tourism/ReviewConversation";
import type { ApiTourismAdminBooking, ApiTourismAdminPartner, ApiTourismBookingEdit, ApiTourismManagedReview, ApiTourismReportAction, ApiTourismReviewReport } from "@/lib/api";
import { amenityLabel, docTypeLabel, formatDay, formatInr, formatInstant, matchesText, nightsBetween, overlapsRange, stars, toCsv } from "@/lib/tourismPackages";

export { matchesText, overlapsRange };
import { AdminTable, td } from "./shared";

// ---------------------------------------------------------------- search, dates and CSV

export interface ListQuery {
  q: string;
  from: string;
  to: string;
}

export const EMPTY_QUERY: ListQuery = { q: "", from: "", to: "" };

export function downloadCsv(filename: string, csv: string) {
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

export function ListToolbar({
  id,
  query,
  onChange,
  placeholder,
  dateLabel,
  count,
  total,
  onExport,
}: {
  id: string;
  query: ListQuery;
  onChange: (q: ListQuery) => void;
  placeholder: string;
  dateLabel: string;
  count: number;
  total: number;
  onExport: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-card border border-charcoal-200 bg-white p-3">
      <div className="min-w-[220px] flex-1">
        <label htmlFor={`${id}-q`} className="mb-1 block text-xs font-semibold text-charcoal-600">
          Search
        </label>
        <div className="relative">
          <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400" aria-hidden />
          <TextInput id={`${id}-q`} className="pl-9" value={query.q} onChange={(e) => onChange({ ...query, q: e.target.value })} placeholder={placeholder} />
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-from`} className="mb-1 block text-xs font-semibold text-charcoal-600">
          {dateLabel} from
        </label>
        <TextInput id={`${id}-from`} type="date" value={query.from} onChange={(e) => onChange({ ...query, from: e.target.value })} />
      </div>
      <div>
        <label htmlFor={`${id}-to`} className="mb-1 block text-xs font-semibold text-charcoal-600">
          to
        </label>
        <TextInput id={`${id}-to`} type="date" value={query.to} onChange={(e) => onChange({ ...query, to: e.target.value })} />
      </div>
      <div className="flex items-center gap-2">
        {query.q || query.from || query.to ? (
          <Button size="sm" variant="tertiary" onClick={() => onChange(EMPTY_QUERY)}>
            Clear
          </Button>
        ) : null}
        <Button size="sm" variant="secondary" icon={LuDownload} onClick={onExport} disabled={count === 0}>
          Export CSV
        </Button>
      </div>
      <p className="w-full text-xs text-charcoal-500" aria-live="polite">
        Showing {count} of {total}
      </p>
    </div>
  );
}

export function bookingsCsv(rows: ApiTourismAdminBooking[]): string {
  return toCsv(
    ["Reference", "Status", "Refund", "Offer", "Kind", "Partner", "Guest", "Phone", "Email", "Start", "End", "Nights", "Units", "Guests", "Unit price", "Discount %", "Total", "Paid", "Payment ID", "Paid at", "Requested at", "Cancel reason"],
    rows.map((b) => [
      b.reference,
      b.status,
      b.refundStatus ?? "",
      b.packageTitle,
      b.kind,
      b.partnerName,
      b.guestName,
      b.guestPhone,
      b.guestEmail,
      b.startDate,
      b.endDate,
      b.nights,
      b.units,
      b.guests,
      b.unitPriceInr,
      b.discountPct,
      b.totalInr,
      b.payment?.amountInr ?? "",
      b.payment?.paymentId ?? "",
      b.payment?.paidAt ?? "",
      b.createdAt,
      b.cancelReason ?? "",
    ]),
  );
}

// ---------------------------------------------------------------- booking edit

/** Staff correction of a booking. The API re-checks capacity and refuses price changes on paid bookings. */
export function BookingEditDialog({ booking, onClose, onDone }: { booking: ApiTourismAdminBooking; onClose: () => void; onDone: (msg: string) => void }) {
  const paid = booking.status === "CONFIRMED" || booking.status === "CHECKED_IN";
  const arrived = booking.status === "CHECKED_IN";
  const stay = booking.kind === "STAY";
  const [f, setF] = useState({
    startDate: booking.startDate,
    endDate: booking.endDate,
    units: String(booking.units),
    guests: String(booking.guests),
    unitPriceInr: String(booking.unitPriceInr),
    discountPct: String(booking.discountPct),
    guestName: booking.guestName,
    guestPhone: booking.guestPhone,
    specialRequests: booking.specialRequests ?? "",
    reason: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((cur) => ({ ...cur, [k]: v }));

  const nights = stay ? nightsBetween(f.startDate, f.endDate) : booking.nights;
  const units = Number(f.units) || 0;
  const price = Number(f.unitPriceInr) || 0;
  const subtotal = stay ? price * units * Math.max(nights, 0) : price * units;
  const total = subtotal - Math.round((subtotal * (Number(f.discountPct) || 0)) / 100);

  const submit = async () => {
    setError(null);
    if (f.reason.trim().length < 3) return setError("Give a reason; the guest and partner will see it.");
    const payload: ApiTourismBookingEdit = { reason: f.reason.trim() };
    if (f.startDate !== booking.startDate) payload.startDate = f.startDate;
    if (stay && f.endDate !== booking.endDate) payload.endDate = f.endDate;
    if (units !== booking.units) payload.units = units;
    if (stay && Number(f.guests) !== booking.guests) payload.guests = Number(f.guests);
    if (!paid && price !== booking.unitPriceInr) payload.unitPriceInr = price;
    if (!paid && Number(f.discountPct) !== booking.discountPct) payload.discountPct = Number(f.discountPct);
    if (f.guestName.trim() !== booking.guestName) payload.guestName = f.guestName.trim();
    if (f.guestPhone.trim() !== booking.guestPhone) payload.guestPhone = f.guestPhone.trim();
    if (f.specialRequests.trim() !== (booking.specialRequests ?? "")) payload.specialRequests = f.specialRequests.trim();
    if (Object.keys(payload).length === 1) return setError("Nothing changed.");
    // Sent along so the API refuses the edit if the guest, partner or another staff member changed the booking meanwhile.
    if (booking.updatedAt) payload.version = booking.updatedAt;
    setBusy(true);
    const res = await adminEditTourismBookingAction(booking.id, payload);
    setBusy(false);
    if (!res.success) return setError(res.error ?? "We could not update this booking.");
    onDone(`Booking ${booking.reference} updated. The guest and partner were notified.`);
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={`Edit booking ${booking.reference}`}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="md" onClick={onClose} disabled={busy}>
            Back
          </Button>
          <Button size="md" onClick={submit} loading={busy}>
            Save changes
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-charcoal-700">
          {booking.packageTitle} · {booking.partnerName}
        </p>
        {paid ? (
          <Notice tone="info">
            This booking is paid, so its price cannot change here. You can move the dates or fix guest details as long as the total stays{" "}
            {formatInr(booking.totalInr)}. To change the price, cancel it (the guest is refunded) and book again.
          </Notice>
        ) : null}
        {arrived ? <Notice tone="info">The guest has checked in: only guest details can change.</Notice> : null}

        {!arrived ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={stay ? "Check-in" : "Date"} htmlFor="be-start">
              <TextInput id="be-start" type="date" value={f.startDate} onChange={(e) => set("startDate", e.target.value)} />
            </Field>
            {stay ? (
              <Field label="Check-out" htmlFor="be-end">
                <TextInput id="be-end" type="date" value={f.endDate} onChange={(e) => set("endDate", e.target.value)} />
              </Field>
            ) : null}
            <Field label={stay ? "Rooms" : "Places"} htmlFor="be-units">
              <TextInput id="be-units" type="number" min={1} max={10} value={f.units} onChange={(e) => set("units", e.target.value)} />
            </Field>
            {stay ? (
              <Field label="Guests" htmlFor="be-guests">
                <TextInput id="be-guests" type="number" min={1} max={200} value={f.guests} onChange={(e) => set("guests", e.target.value)} />
              </Field>
            ) : null}
          </div>
        ) : null}

        {!paid ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`Unit price (₹ per ${stay ? "room per night" : "place"})`} htmlFor="be-price">
              <TextInput id="be-price" type="number" min={0} value={f.unitPriceInr} onChange={(e) => set("unitPriceInr", e.target.value)} />
            </Field>
            <Field label="Discount (%)" htmlFor="be-disc">
              <TextInput id="be-disc" type="number" min={0} max={90} value={f.discountPct} onChange={(e) => set("discountPct", e.target.value)} />
            </Field>
          </div>
        ) : null}
        {!arrived ? (
          <p className="text-sm">
            New total: <strong>{formatInr(Math.max(0, total))}</strong>
            {total !== booking.totalInr ? <span className="text-charcoal-500"> (was {formatInr(booking.totalInr)})</span> : null}
          </p>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Guest name" htmlFor="be-name">
            <TextInput id="be-name" value={f.guestName} maxLength={120} onChange={(e) => set("guestName", e.target.value)} />
          </Field>
          <Field label="Guest mobile" htmlFor="be-phone">
            <TextInput id="be-phone" value={f.guestPhone} maxLength={16} onChange={(e) => set("guestPhone", e.target.value)} />
          </Field>
        </div>
        <Field label="Special requests" htmlFor="be-req">
          <Textarea id="be-req" rows={2} maxLength={500} value={f.specialRequests} onChange={(e) => set("specialRequests", e.target.value)} />
        </Field>
        <Field label="Reason for the change" htmlFor="be-reason" required hint="Shown to the guest and the partner, and kept in the audit log.">
          <Textarea id="be-reason" rows={2} maxLength={500} value={f.reason} onChange={(e) => set("reason", e.target.value)} />
        </Field>
        {error ? <Notice tone="error">{error}</Notice> : null}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- partner verification

const VSTATE: Record<ApiTourismAdminPartner["verification"]["state"], { label: string; tone: "success" | "warning" | "error" | "neutral" }> = {
  VERIFIED: { label: "Verified", tone: "success" },
  REQUESTED: { label: "Check requested", tone: "warning" },
  NEEDS_CHANGES: { label: "Sent back", tone: "error" },
  NOT_REQUESTED: { label: "Not requested", tone: "neutral" },
};

export function VerificationPanel({ partners, onDone }: { partners: ApiTourismAdminPartner[] | null; onDone: (msg: { tone: "success" | "error"; text: string }) => void }) {
  const [query, setQuery] = useState<ListQuery>(EMPTY_QUERY);
  const [onlyRequested, setOnlyRequested] = useState(true);
  const [target, setTarget] = useState<{ partner: ApiTourismAdminPartner; verified: boolean } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const all = partners ?? [];
  const rows = all.filter(
    (p) =>
      (!onlyRequested || p.verification.state === "REQUESTED") &&
      matchesText(query.q, p.businessName, p.location, p.contactName, p.contactEmail, p.contactPhone, p.serviceType) &&
      overlapsRange(p.submittedAt.slice(0, 10), p.submittedAt.slice(0, 10), query.from, query.to),
  );

  const decide = async () => {
    if (!target) return;
    if (!target.verified && note.trim().length < 3) return setError("Tell the partner what to fix.");
    setBusy(true);
    setError(null);
    const res = await adminVerifyTourismPartnerAction(target.partner.id, target.verified, note);
    setBusy(false);
    if (!res.success) return setError(res.error ?? "We could not save this.");
    setTarget(null);
    onDone({ tone: "success", text: target.verified ? `${target.partner.businessName} is verified.` : `Sent back to ${target.partner.businessName}.` });
  };

  const exportCsv = () =>
    downloadCsv(
      "tourism-partners.csv",
      toCsv(
        ["Business", "Type", "Location", "Application", "Verification", "Documents", "Packages", "Bookings", "Distance km", "Contact", "Email", "Phone", "Applied"],
        rows.map((p) => [
          p.businessName,
          p.serviceType,
          p.location,
          p.status,
          p.verification.state,
          p.verification.documents.length,
          p.packageCount,
          p.bookingCount,
          p.distanceKm ?? "",
          p.contactName ?? "",
          p.contactEmail ?? "",
          p.contactPhone ?? "",
          p.submittedAt,
        ]),
      ),
    );

  return (
    <div className="space-y-3">
      <ListToolbar id="tv" query={query} onChange={setQuery} placeholder="Business, contact, phone…" dateLabel="Applied" count={rows.length} total={all.length} onExport={exportCsv} />
      <label className="flex items-center gap-2 text-sm text-charcoal-700">
        <input type="checkbox" className="h-4 w-4 accent-brand-red" checked={onlyRequested} onChange={(e) => setOnlyRequested(e.target.checked)} />
        Only partners waiting for a check
      </label>
      <AdminTable columns={["Partner", "Documents", "Location & amenities", "Status", ""]} empty="No partners here." isEmpty={rows.length === 0} caption="Tourism partner verification">
        {rows.map((p) => {
          const st = VSTATE[p.verification.state];
          return (
            <tr key={p.id}>
              <td className={`${td} max-w-xs`}>
                <p className="font-semibold text-charcoal-900">{p.businessName}</p>
                <p className="text-xs text-charcoal-500">
                  {p.serviceType} · application {p.status}
                  {p.accountSuspended ? " · account suspended" : ""}
                </p>
                <p className="text-xs text-charcoal-500">{[p.contactName, p.contactPhone, p.contactEmail].filter(Boolean).join(" · ")}</p>
              </td>
              <td className={td}>
                {p.verification.documents.length ? (
                  <ul className="space-y-1">
                    {p.verification.documents.map((d) => (
                      <li key={d.id}>
                        <a
                          href={`/api/admin/tourism/partners/${p.id}/documents/${d.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sm font-semibold text-brand-red hover:underline"
                        >
                          {docTypeLabel(d.docType)} <LuExternalLink className="h-3.5 w-3.5" aria-hidden />
                        </a>
                        <span className="ml-1 text-xs text-charcoal-500">{formatInstant(d.uploadedAt)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-xs text-charcoal-500">None uploaded</span>
                )}
              </td>
              <td className={td}>
                <p className="text-sm">{p.location}</p>
                <p className="text-xs text-charcoal-500">
                  {p.distanceKm != null ? `About ${p.distanceKm} km from start` : "No map pin"}
                  {p.amenities.length ? ` · ${p.amenities.slice(0, 4).map(amenityLabel).join(", ")}${p.amenities.length > 4 ? "…" : ""}` : ""}
                </p>
              </td>
              <td className={td}>
                <Badge tone={st.tone}>{st.label}</Badge>
                {p.verification.requestedAt ? <p className="mt-1 text-xs text-charcoal-500">Asked {formatInstant(p.verification.requestedAt)}</p> : null}
                {p.verification.note ? <p className="mt-1 max-w-[16rem] text-xs text-charcoal-500">Note: {p.verification.note}</p> : null}
              </td>
              <td className={td}>
                <div className="flex flex-wrap justify-end gap-2">
                  {p.verification.state !== "VERIFIED" ? (
                    <Button
                      size="sm"
                      disabled={!p.verification.documents.length}
                      onClick={() => {
                        setNote("");
                        setError(null);
                        setTarget({ partner: p, verified: true });
                      }}
                    >
                      Verify
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setNote("");
                      setError(null);
                      setTarget({ partner: p, verified: false });
                    }}
                  >
                    {p.verification.state === "VERIFIED" ? "Revoke" : "Ask to fix"}
                  </Button>
                </div>
              </td>
            </tr>
          );
        })}
      </AdminTable>

      {target ? (
        <Modal
          open
          onClose={() => setTarget(null)}
          title={target.verified ? `Verify ${target.partner.businessName}?` : `Send back to ${target.partner.businessName}`}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="md" onClick={() => setTarget(null)} disabled={busy}>
                Back
              </Button>
              <Button size="md" onClick={decide} loading={busy}>
                {target.verified ? "Mark verified" : "Send back"}
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-charcoal-700">
              {target.verified
                ? "Confirm you opened and checked the documents. Guests will see a Verified business badge."
                : "The partner sees this note and can upload corrected documents. Any Verified badge is removed."}
            </p>
            <Field label={target.verified ? "Note (optional)" : "What to fix"} htmlFor="tv-note" required={!target.verified}>
              <Textarea id="tv-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {error ? <Notice tone="error">{error}</Notice> : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- reviews

/**
 * Every guest review with its conversation. Staff reply (badged Organisers), hide a review with a reason the guest
 * sees, show it again, or delete reviews and replies. Reviews with open reports are marked.
 */
export function ReviewsPanel({
  reviews,
  viewerId,
  onDone,
}: {
  reviews: ApiTourismManagedReview[] | null;
  viewerId: string | null;
  onDone: (msg: { tone: "success" | "error"; text: string }) => void;
}) {
  const [query, setQuery] = useState<ListQuery>(EMPTY_QUERY);
  const [onlyReported, setOnlyReported] = useState(false);
  const [target, setTarget] = useState<ApiTourismManagedReview | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const all = reviews ?? [];
  const rows = all.filter(
    (r) =>
      (!onlyReported || (r.openReports ?? 0) > 0) &&
      matchesText(query.q, r.authorName, r.comment, r.packageTitle, r.partnerName, r.bookingReference, ...r.replies.map((x) => x.body)) &&
      overlapsRange(r.createdAt.slice(0, 10), r.createdAt.slice(0, 10), query.from, query.to),
  );
  const reported = all.filter((r) => (r.openReports ?? 0) > 0).length;

  const setHidden = async (r: ApiTourismManagedReview, hidden: boolean, why?: string) => {
    setBusy(r.id);
    setError(null);
    const res = await adminSetTourismReviewHiddenAction(r.id, hidden, why);
    setBusy(null);
    if (!res.success) {
      if (hidden) setError(res.error ?? "We could not hide this review.");
      else onDone({ tone: "error", text: res.error ?? "We could not restore this review." });
      return;
    }
    setTarget(null);
    onDone({ tone: "success", text: hidden ? "Review hidden. The guest was told why." : "Review is public again." });
  };

  const exportCsv = () =>
    downloadCsv(
      "tourism-reviews.csv",
      toCsv(
        ["Date", "Booking", "Offer", "Partner", "Guest", "Rating", "Comment", "Replies", "Conversation", "Open reports", "Hidden", "Hidden reason"],
        rows.map((r) => [
          r.createdAt,
          r.bookingReference,
          r.packageTitle,
          r.partnerName,
          r.authorName,
          r.rating,
          r.comment,
          r.replies.length,
          r.replies.map((x) => `${x.authorName}${x.authorRole === "OWNER" ? " (Host)" : x.authorRole === "ADMIN" ? " (Organisers)" : ""}: ${x.body}`).join(" | "),
          r.openReports ?? 0,
          r.hidden ? "yes" : "no",
          r.hiddenReason,
        ]),
      ),
    );

  return (
    <div className="space-y-3">
      <ListToolbar id="tr" query={query} onChange={setQuery} placeholder="Guest, offer, partner, words…" dateLabel="Written" count={rows.length} total={all.length} onExport={exportCsv} />
      {reported ? (
        <label className="inline-flex items-center gap-2 text-sm font-semibold text-charcoal-700">
          <input type="checkbox" checked={onlyReported} onChange={(e) => setOnlyReported(e.target.checked)} />
          Only reviews with open reports ({reported})
        </label>
      ) : null}
      <AdminTable columns={["Review and conversation", "Offer", "Status", "Actions"]} empty="No reviews here." isEmpty={rows.length === 0} caption="Tourism reviews">
        {rows.map((r) => (
          <tr key={r.id} className="align-top">
            <td className={`${td} min-w-[22rem] max-w-xl`}>
              <p className="text-sm">
                <span className="tracking-wider text-[#C78A12]" aria-label={`${r.rating} out of 5`}>
                  {stars(r.rating)}
                </span>{" "}
                <span className="font-semibold">{r.authorName}</span> <span className="text-xs text-charcoal-500">{formatInstant(r.createdAt)}</span>
              </p>
              {r.comment ? <p className="mt-1 whitespace-pre-line break-words text-sm text-charcoal-700">{r.comment}</p> : null}
              <ReviewConversation review={r} viewer={viewerId ? { id: viewerId, role: "SUPER_ADMIN" } : null} closed={r.hidden} />
            </td>
            <td className={td}>
              <p className="font-semibold">{r.packageTitle}</p>
              <p className="text-xs text-charcoal-500">
                {r.partnerName} · Ref {r.bookingReference}
                {r.stayDate ? ` · ${formatDay(r.stayDate)}` : ""}
              </p>
              {r.packageId && !r.hidden ? (
                <a href={`/tourism/${r.packageId}#review-${r.id}`} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-red hover:underline">
                  Open on the website <LuExternalLink className="h-3 w-3" aria-hidden />
                </a>
              ) : null}
            </td>
            <td className={td}>
              <div className="flex flex-col items-start gap-1">
                {r.hidden ? <Badge tone="neutral">Hidden</Badge> : <Badge tone="success">Public</Badge>}
                {r.openReports ? <Badge tone="warning">{r.openReports} open report{r.openReports === 1 ? "" : "s"}</Badge> : null}
              </div>
              {r.hiddenReason ? <p className="mt-1 max-w-[14rem] text-xs text-charcoal-500">{r.hiddenReason}</p> : null}
            </td>
            <td className={td}>
              <div className="flex flex-wrap justify-end gap-2">
                {r.hidden ? (
                  <Button size="sm" variant="secondary" loading={busy === r.id} onClick={() => setHidden(r, false)}>
                    Show again
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setReason("");
                      setError(null);
                      setTarget(r);
                    }}
                  >
                    Hide
                  </Button>
                )}
              </div>
            </td>
          </tr>
        ))}
      </AdminTable>

      <Modal
        open={Boolean(target)}
        onClose={() => (busy ? undefined : setTarget(null))}
        title="Hide this review?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setTarget(null)} disabled={busy !== null}>
              Back
            </Button>
            <Button
              loading={Boolean(target) && busy === target?.id}
              onClick={() => (reason.trim().length < 3 ? setError("Give a short reason (the guest sees it).") : target && setHidden(target, true, reason.trim()))}
            >
              Hide review
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-charcoal-700">It is removed from the website and the rating average, with its replies. The guest is told why. You can show it again later.</p>
          <Field label="Reason" htmlFor="tr-reason" required>
            <TextInput id="tr-reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contains personal contact details" />
          </Field>
          {error ? <Notice tone="error">{error}</Notice> : null}
        </div>
      </Modal>
    </div>
  );
}

const REPORT_DONE: Record<string, string> = {
  NONE: "Kept",
  HID_REVIEW: "Review hidden",
  DELETED_REVIEW: "Review deleted",
  DELETED_REPLY: "Reply deleted",
};

type Decision = { report: ApiTourismReviewReport; status: "RESOLVED" | "DISMISSED"; action: ApiTourismReportAction };

/**
 * Reports on reviews and replies. Each shows a copy of what was reported (kept even after it is removed), what it
 * looks like now, and one-step decisions: keep it, hide the review, or delete the review / reply. Other open reports
 * about the same thing are closed together, and the people who reported it are told.
 */
export function ReviewReportsPanel({ reports, onDone }: { reports: ApiTourismReviewReport[]; onDone: (msg: { tone: "success" | "error"; text: string }) => void }) {
  const [show, setShow] = useState<"OPEN" | "ALL">("OPEN");
  const [decision, setDecision] = useState<Decision | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (reports.length === 0) return null;

  const open = reports.filter((r) => r.status === "OPEN");
  const list = show === "OPEN" ? open : reports;

  const decide = (report: ApiTourismReviewReport, status: Decision["status"], action: ApiTourismReportAction) => {
    setDecision({ report, status, action });
    setNote("");
    setError(null);
  };

  async function confirm() {
    if (!decision) return;
    if (decision.action === "HIDE_REVIEW" && note.trim().length < 3) return setError("Give a short reason. The guest sees it.");
    setBusy(true);
    const res = await adminResolveReportAction(decision.report.id, { status: decision.status, action: decision.action, note });
    setBusy(false);
    if (!res.success) return setError(res.error ?? "We could not update the report.");
    setDecision(null);
    const closed = res.data?.closed ?? 1;
    onDone({ tone: "success", text: `${decision.status === "DISMISSED" ? "Report dismissed: the content stays" : "Done"}.${closed > 1 ? ` ${closed} reports about the same thing were closed.` : ""}` });
  }

  const title = decision
    ? decision.status === "DISMISSED"
      ? "Keep it and close the report?"
      : decision.action === "HIDE_REVIEW"
        ? "Hide this review?"
        : decision.action === "DELETE_REVIEW"
          ? "Delete this review and its replies?"
          : decision.action === "DELETE_REPLY"
            ? "Delete this reply?"
            : "Close the report?"
    : "";

  return (
    <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-charcoal-900">Reported reviews and replies ({open.length} open)</h3>
        <div className="inline-flex rounded-btn border border-charcoal-200 bg-white p-0.5 text-xs font-semibold">
          {(["OPEN", "ALL"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)} className={`rounded-[6px] px-3 py-1 ${show === k ? "bg-charcoal-900 text-white" : "text-charcoal-700"}`}>
              {k === "OPEN" ? "Open" : "All, with history"}
            </button>
          ))}
        </div>
      </div>
      {list.length === 0 ? <p className="text-sm text-charcoal-600">No open reports.</p> : null}
      <ul className="space-y-2.5">
        {list.map((rep) => (
          <li key={rep.id} className="rounded-lg border border-charcoal-200 bg-white p-3 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="flex flex-wrap items-center gap-2">
                  <Badge tone={rep.status === "OPEN" ? "warning" : rep.status === "RESOLVED" ? "success" : "neutral"}>
                    {rep.status === "OPEN" ? "Open" : rep.status === "RESOLVED" ? "Resolved" : "Dismissed"}
                  </Badge>
                  <Badge tone="neutral">{rep.kind === "REPLY" ? "Reply" : "Review"}</Badge>
                  <span className="text-xs text-charcoal-500">
                    Reported by {rep.reporterName} · {formatInstant(rep.createdAt)}
                    {rep.packageTitle ? ` · ${rep.packageTitle}` : ""}
                    {rep.partnerName ? ` (${rep.partnerName})` : ""}
                  </span>
                </p>
                <p className="text-xs text-charcoal-700">
                  <strong>Reason:</strong> {rep.reason}
                </p>
                <blockquote className="rounded bg-surface-soft px-2.5 py-1.5 text-xs text-charcoal-700">
                  <strong>{rep.snapshotAuthor ?? "Someone"}:</strong> {rep.snapshot}
                </blockquote>
                {rep.contentRemoved ? (
                  <p className="text-xs text-charcoal-500">Already removed from the website.</p>
                ) : rep.reviewHidden ? (
                  <p className="text-xs text-charcoal-500">The review is hidden from the website.</p>
                ) : rep.currentText !== null && rep.currentText !== rep.snapshot ? (
                  <p className="text-xs text-charcoal-500">Changed since the report: “{rep.currentText}”</p>
                ) : null}
                {rep.status !== "OPEN" ? (
                  <p className="text-xs text-charcoal-500">
                    {REPORT_DONE[rep.action ?? "NONE"] ?? rep.action} by {rep.resolvedBy ?? "staff"}
                    {rep.resolvedAt ? ` · ${formatInstant(rep.resolvedAt)}` : ""}
                    {rep.resolutionNote ? ` · “${rep.resolutionNote}”` : ""}
                  </p>
                ) : null}
                {rep.packageId && !rep.contentRemoved && !rep.reviewHidden && rep.reviewId ? (
                  <a href={`/tourism/${rep.packageId}#${rep.kind === "REPLY" && rep.replyId ? `reply-${rep.replyId}` : `review-${rep.reviewId}`}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-red hover:underline">
                    See it on the website <LuExternalLink className="h-3 w-3" aria-hidden />
                  </a>
                ) : null}
              </div>
              {rep.status === "OPEN" ? (
                <div className="flex flex-wrap gap-2">
                  {!rep.contentRemoved && rep.kind === "REPLY" ? (
                    <Button size="sm" onClick={() => decide(rep, "RESOLVED", "DELETE_REPLY")}>
                      Delete reply
                    </Button>
                  ) : null}
                  {!rep.contentRemoved && rep.kind === "REVIEW" && !rep.reviewHidden ? (
                    <Button size="sm" onClick={() => decide(rep, "RESOLVED", "HIDE_REVIEW")}>
                      Hide review
                    </Button>
                  ) : null}
                  {!rep.contentRemoved && rep.kind === "REVIEW" ? (
                    <Button size="sm" variant="secondary" onClick={() => decide(rep, "RESOLVED", "DELETE_REVIEW")}>
                      Delete review
                    </Button>
                  ) : null}
                  {rep.contentRemoved || rep.reviewHidden ? (
                    <Button size="sm" variant="secondary" onClick={() => decide(rep, "RESOLVED", "NONE")}>
                      Close report
                    </Button>
                  ) : null}
                  <Button size="sm" variant="tertiary" onClick={() => decide(rep, "DISMISSED", "NONE")}>
                    Keep it
                  </Button>
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <Modal
        open={Boolean(decision)}
        onClose={() => (busy ? undefined : setDecision(null))}
        title={title}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDecision(null)} disabled={busy}>
              Back
            </Button>
            <Button loading={busy} onClick={() => void confirm()}>
              Confirm
            </Button>
          </>
        }
      >
        {decision ? (
          <div className="space-y-3 text-sm">
            <blockquote className="rounded-lg border-l-4 border-charcoal-200 bg-surface-soft px-3 py-2 text-charcoal-700">{decision.report.snapshot}</blockquote>
            <p className="text-charcoal-600">
              {decision.status === "DISMISSED"
                ? "The content stays on the website. The person who reported it is told it was checked."
                : decision.action === "HIDE_REVIEW"
                  ? "The review and its replies leave the website and the rating average. The guest sees your reason. You can show it again from the review list."
                  : decision.action === "DELETE_REVIEW"
                    ? "The review and every reply under it are removed for good. The report keeps a copy of the text."
                    : decision.action === "DELETE_REPLY"
                      ? "The reply is removed for good. The report keeps a copy of the text."
                      : "The report is closed."}
            </p>
            <Field label={decision.action === "HIDE_REVIEW" ? "Reason (shown to the guest)" : "Note (optional, kept with the report)"} htmlFor="report-note" required={decision.action === "HIDE_REVIEW"}>
              <Textarea id="report-note" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {error ? <Notice tone="error">{error}</Notice> : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
