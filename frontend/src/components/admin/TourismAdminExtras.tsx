"use client";

import { useState } from "react";
import { LuDownload, LuExternalLink, LuSearch } from "react-icons/lu";
import {
  addReviewReplyAction,
  adminDeleteReplyAction,
  adminDeleteReviewAction,
  adminEditTourismBookingAction,
  adminResolveReportAction,
  adminSetTourismReviewHiddenAction,
  adminVerifyTourismPartnerAction,
} from "@/app/actions/tourism";
import { Badge, Button, Field, Modal, Notice, TextInput, Textarea } from "@/components/ui";
import type { ApiTourismAdminBooking, ApiTourismAdminPartner, ApiTourismBookingEdit, ApiTourismManagedReview, ApiTourismReviewReport } from "@/lib/api";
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

export function ReviewsPanel({ reviews, onDone }: { reviews: ApiTourismManagedReview[] | null; onDone: (msg: { tone: "success" | "error"; text: string }) => void }) {
  const [query, setQuery] = useState<ListQuery>(EMPTY_QUERY);
  const [target, setTarget] = useState<ApiTourismManagedReview | null>(null);
  const [replyTarget, setReplyTarget] = useState<ApiTourismManagedReview | null>(null);
  const [replyText, setReplyText] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ApiTourismManagedReview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const all = reviews ?? [];
  const rows = all.filter(
    (r) =>
      matchesText(query.q, r.authorName, r.comment, r.packageTitle, r.partnerName, r.bookingReference) &&
      overlapsRange(r.createdAt.slice(0, 10), r.createdAt.slice(0, 10), query.from, query.to),
  );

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
        ["Date", "Booking", "Offer", "Partner", "Guest", "Rating", "Comment", "Partner reply", "Hidden", "Hidden reason"],
        rows.map((r) => [r.createdAt, r.bookingReference, r.packageTitle, r.partnerName, r.authorName, r.rating, r.comment, r.partnerReply, r.hidden ? "yes" : "no", r.hiddenReason]),
      ),
    );

  return (
    <div className="space-y-3">
      <ListToolbar id="tr" query={query} onChange={setQuery} placeholder="Guest, offer, partner, words…" dateLabel="Written" count={rows.length} total={all.length} onExport={exportCsv} />
      <AdminTable columns={["Review", "Offer", "Status", "Actions"]} empty="No reviews here." isEmpty={rows.length === 0} caption="Tourism reviews">
        {rows.map((r) => (
          <tr key={r.id}>
            <td className={`${td} max-w-md`}>
              <p className="text-sm">
                <span className="tracking-wider text-[#C78A12]" aria-label={`${r.rating} out of 5`}>
                  {stars(r.rating)}
                </span>{" "}
                <span className="font-semibold">{r.authorName}</span> <span className="text-xs text-charcoal-500">{formatInstant(r.createdAt)}</span>
              </p>
              {r.comment ? <p className="mt-1 text-sm text-charcoal-700">{r.comment}</p> : null}
              {r.partnerReply ? <p className="mt-1 text-xs text-charcoal-500">Partner reply: {r.partnerReply}</p> : null}
            </td>
            <td className={td}>
              <p className="font-semibold">{r.packageTitle}</p>
              <p className="text-xs text-charcoal-500">
                {r.partnerName} · Ref {r.bookingReference}
                {r.stayDate ? ` · ${formatDay(r.stayDate)}` : ""}
              </p>
            </td>
            <td className={td}>
              {r.hidden ? <Badge tone="neutral">Hidden</Badge> : <Badge tone="success">Public</Badge>}
              {r.hiddenReason ? <p className="mt-1 max-w-[14rem] text-xs text-charcoal-500">{r.hiddenReason}</p> : null}
            </td>
            <td className={td}>
              <div className="flex flex-wrap justify-end gap-2">
                {!r.hidden ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy === r.id}
                    onClick={() => {
                      setReplyText("");
                      setError(null);
                      setReplyTarget(r);
                    }}
                  >
                    Reply
                  </Button>
                ) : null}
                {r.hidden ? (
                  <Button size="sm" variant="secondary" loading={busy === r.id} onClick={() => setHidden(r, false)}>
                    Show again
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="tertiary"
                    onClick={() => {
                      setReason("");
                      setError(null);
                      setTarget(r);
                    }}
                  >
                    Hide
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy === r.id}
                  onClick={() => setDeleteTarget(r)}
                >
                  Delete
                </Button>
              </div>
            </td>
          </tr>
        ))}
      </AdminTable>

      {deleteTarget ? (
        <Modal
          open
          onClose={() => (busy ? undefined : setDeleteTarget(null))}
          title="Delete this review permanently?"
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="md" onClick={() => setDeleteTarget(null)} disabled={busy !== null}>
                Cancel
              </Button>
              <Button
                size="md"
                loading={busy === deleteTarget.id}
                onClick={async () => {
                  const id = deleteTarget.id;
                  setBusy(id);
                  const res = await adminDeleteReviewAction(id);
                  setBusy(null);
                  if (!res.success) {
                    onDone({ tone: "error", text: res.error ?? "Could not delete review." });
                    return;
                  }
                  setDeleteTarget(null);
                  onDone({ tone: "success", text: "Review deleted permanently." });
                }}
              >
                Delete review
              </Button>
            </div>
          }
        >
          <div className="space-y-3 text-sm">
            {deleteTarget.comment ? (
              <blockquote className="rounded-lg border-l-4 border-brand-red/40 bg-surface-soft px-3 py-2 text-charcoal-700">
                {deleteTarget.comment}
              </blockquote>
            ) : null}
            <p className="text-charcoal-600">This permanently removes the review by <strong>{deleteTarget.authorName}</strong> and all replies under it.</p>
          </div>
        </Modal>
      ) : null}

      {replyTarget ? (
        <Modal
          open
          onClose={() => setReplyTarget(null)}
          title={`Reply as Admin to ${replyTarget.authorName}`}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="md" onClick={() => setReplyTarget(null)} disabled={busy !== null}>
                Cancel
              </Button>
              <Button
                size="md"
                loading={busy === replyTarget.id}
                onClick={async () => {
                  const body = replyText.trim();
                  if (!body) {
                    setError("Write a reply first.");
                    return;
                  }
                  setBusy(replyTarget.id);
                  setError(null);
                  const res = await addReviewReplyAction(replyTarget.id, body);
                  setBusy(null);
                  if (!res.success) {
                    setError(res.error ?? "Could not post reply.");
                    return;
                  }
                  setReplyTarget(null);
                  setReplyText("");
                  onDone({ tone: "success", text: "Reply posted with Admin badge." });
                }}
              >
                Post reply
              </Button>
            </div>
          }
        >
          <div className="space-y-3 text-sm">
            {replyTarget.comment ? (
              <blockquote className="rounded-lg border-l-4 border-charcoal-200 bg-surface-soft px-3 py-2 text-charcoal-700">
                {replyTarget.comment}
              </blockquote>
            ) : null}
            <p className="text-xs text-charcoal-500">Your reply appears publicly under this review with an <strong>Admin</strong> badge.</p>
            <Field label="Your reply" htmlFor="tr-admin-reply" required>
              <Textarea id="tr-admin-reply" rows={3} maxLength={1000} value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Write an official response..." />
            </Field>
            {error ? <Notice tone="error">{error}</Notice> : null}
          </div>
        </Modal>
      ) : null}

      {target ? (
        <Modal
          open
          onClose={() => setTarget(null)}
          title="Hide this review?"
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="md" onClick={() => setTarget(null)} disabled={busy !== null}>
                Back
              </Button>
              <Button
                size="md"
                loading={busy === target.id}
                onClick={() => (reason.trim().length < 3 ? setError("Give a short reason (the guest sees it).") : setHidden(target, true, reason.trim()))}
              >
                Hide review
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-charcoal-700">It is removed from the public pages and the rating average. The guest is told why.</p>
            <Field label="Reason" htmlFor="tr-reason" required>
              <TextInput id="tr-reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contains personal contact details" />
            </Field>
            {error ? <Notice tone="error">{error}</Notice> : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

/** Owner-submitted reports of guest reviews and replies for admin moderation. */
export function ReviewReportsPanel({
  reports,
  onDone,
}: {
  reports: ApiTourismReviewReport[];
  onDone: (msg: { tone: "success" | "error"; text: string }) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  if (reports.length === 0) return null;

  return (
    <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/40 p-4">
      <h3 className="text-sm font-bold text-charcoal-900">Reported reviews &amp; replies ({reports.filter((r) => r.status === "OPEN").length} open)</h3>
      <ul className="space-y-2.5">
        {reports.map((rep) => (
          <li key={rep.id} className="rounded-lg border border-charcoal-200 bg-white p-3 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <p className="flex flex-wrap items-center gap-2">
                  <Badge tone={rep.status === "OPEN" ? "warning" : rep.status === "RESOLVED" ? "success" : "neutral"}>{rep.status}</Badge>
                  <Badge tone="neutral">{rep.replyId ? "Reply" : "Review"}</Badge>
                  <span className="text-xs text-charcoal-500">Reported by {rep.reporterName}</span>
                </p>
                <p className="text-xs text-charcoal-700">
                  <strong>Reason:</strong> {rep.reason}
                </p>
                <blockquote className="rounded bg-surface-soft px-2.5 py-1.5 text-xs text-charcoal-700">
                  {rep.replyId ? `${rep.replyAuthor ?? "User"}: ${rep.replyBody ?? ""}` : `${rep.reviewAuthor ?? "User"}: ${rep.reviewComment ?? ""}`}
                </blockquote>
              </div>
              {rep.status === "OPEN" ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy === rep.id}
                    onClick={async () => {
                      if (!window.confirm(`Delete this reported ${rep.replyId ? "reply" : "review"} permanently?`)) return;
                      setBusy(rep.id);
                      const del = rep.replyId ? await adminDeleteReplyAction(rep.replyId) : rep.reviewId ? await adminDeleteReviewAction(rep.reviewId) : null;
                      if (del && !del.success) {
                        setBusy(null);
                        onDone({ tone: "error", text: del.error ?? "Could not delete content." });
                        return;
                      }
                      await adminResolveReportAction(rep.id, "RESOLVED");
                      setBusy(null);
                      onDone({ tone: "success", text: "Reported content deleted and report resolved." });
                    }}
                  >
                    Delete content
                  </Button>
                  <Button
                    size="sm"
                    variant="tertiary"
                    disabled={busy === rep.id}
                    onClick={async () => {
                      setBusy(rep.id);
                      const res = await adminResolveReportAction(rep.id, "DISMISSED");
                      setBusy(null);
                      if (!res.success) onDone({ tone: "error", text: res.error ?? "Could not dismiss report." });
                      else onDone({ tone: "success", text: "Report dismissed." });
                    }}
                  >
                    Dismiss
                  </Button>
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
