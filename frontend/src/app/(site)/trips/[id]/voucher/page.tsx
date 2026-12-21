import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LuArrowLeft } from "react-icons/lu";
import { Notice } from "@/components/ui";
import { PrintButton } from "@/components/tourism/PrintButton";
import { api, type ApiTourismGuestBooking } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";
import { BOOKING_STATUS, bookingDates, formatInr, formatInstant, kindLabel } from "@/lib/tourismPackages";

export const metadata: Metadata = { title: "Booking voucher | Rajgir Marathon", robots: { index: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-charcoal-100 py-1.5 text-sm last:border-0">
      <dt className="text-charcoal-500">{label}</dt>
      <dd className="text-right font-semibold text-charcoal-900">{value}</dd>
    </div>
  );
}

function unitWord(b: ApiTourismGuestBooking) {
  const w = b.kind === "STAY" ? "room" : b.kind === "PACKAGE" ? "person" : "seat";
  return `${b.units} ${w}${b.units === 1 ? "" : "s"}`;
}

/**
 * The guest's booking voucher and payment receipt, ready to print or save as PDF (hotels and police verification
 * often ask for one). Shown only for the signed-in guest's own booking; the API checks ownership.
 */
export default async function VoucherPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requireUser(`/trips/${id}/voucher`);
  const ctx = await authContext();
  const res = ctx ? await api.tourism.myBooking(id, ctx) : null;
  if (res && !res.success && res.statusCode === 404) notFound();
  const b = res?.success ? res.data : null;

  if (!b) {
    return (
      <main className="mx-auto max-w-[760px] px-4 py-10 font-manrope">
        <Notice tone="warning" title="This voucher could not be loaded">
          {res?.error ?? "Please refresh the page in a moment."}
        </Notice>
      </main>
    );
  }

  const st = BOOKING_STATUS[b.status];
  const pay = b.payment;
  const subtotal = b.kind === "STAY" ? b.unitPriceInr * b.units * b.nights : b.unitPriceInr * b.units;
  const discount = subtotal - b.totalInr;
  const issued = new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

  return (
    <main className="min-h-screen bg-surface-soft px-4 py-6 font-manrope text-charcoal-900 print:bg-white print:p-0">
      <div className="mx-auto max-w-[760px]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link href="/trips" className="inline-flex items-center gap-1 text-sm font-semibold text-charcoal-700 hover:text-brand-red">
            <LuArrowLeft className="h-4 w-4" aria-hidden /> My trips
          </Link>
          {b.hasVoucher ? <PrintButton /> : null}
        </div>

        {!b.hasVoucher ? (
          <Notice tone="info" title="The voucher is not ready yet">
            A voucher is issued once the booking is confirmed. Current status: {st.label}.
          </Notice>
        ) : (
          <>
            {/* ------------------------------------------------ voucher */}
            <section aria-labelledby="voucher-title" className="rounded-card border border-charcoal-200 bg-white p-6 print:border-charcoal-400">
              <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-charcoal-900 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-brand-red">Rajgir Marathon · Tourism</p>
                  <h1 id="voucher-title" className="mt-1 font-barlow text-3xl font-bold uppercase">
                    Booking voucher
                  </h1>
                </div>
                <div className="text-right">
                  <p className="text-xs text-charcoal-500">Booking reference</p>
                  <p className="font-mono text-2xl font-bold tracking-wider">{b.reference}</p>
                  <p className="mt-1 text-xs font-semibold">{st.label}</p>
                </div>
              </header>

              <div className="mt-4 grid gap-6 sm:grid-cols-2">
                <div>
                  <h2 className="text-xs font-bold uppercase text-charcoal-500">Guest</h2>
                  <dl className="mt-1">
                    <Row label="Name" value={b.guestName ?? "—"} />
                    <Row label="Mobile" value={b.guestPhone ?? "—"} />
                    <Row label="Email" value={b.guestEmail ?? "—"} />
                    {b.kind === "STAY" ? <Row label="Guests" value={b.guests} /> : null}
                  </dl>
                </div>
                <div>
                  <h2 className="text-xs font-bold uppercase text-charcoal-500">Provider</h2>
                  <dl className="mt-1">
                    <Row label="Partner" value={b.partnerName} />
                    {b.location ? <Row label="Address / area" value={b.location} /> : null}
                    {b.partnerContact?.phone ? <Row label="Phone" value={b.partnerContact.phone} /> : null}
                    {b.partnerContact?.email ? <Row label="Email" value={b.partnerContact.email} /> : null}
                  </dl>
                </div>
              </div>

              <div className="mt-5">
                <h2 className="text-xs font-bold uppercase text-charcoal-500">Booking</h2>
                <dl className="mt-1">
                  <Row label="Offer" value={`${b.packageTitle} (${kindLabel(b.kind)})`} />
                  <Row label={b.kind === "STAY" ? "Check-in → check-out" : "Date"} value={bookingDates(b)} />
                  <Row label="Quantity" value={unitWord(b)} />
                  <Row label="Total" value={formatInr(b.totalInr)} />
                </dl>
              </div>

              {b.specialRequests ? (
                <p className="mt-4 text-sm">
                  <span className="font-semibold">Special requests: </span>
                  {b.specialRequests}
                </p>
              ) : null}
              {b.cancellationPolicy ? (
                <div className="mt-4 text-xs text-charcoal-600">
                  <p className="font-semibold">Cancellation policy</p>
                  <p className="whitespace-pre-line">{b.cancellationPolicy}</p>
                </div>
              ) : null}
              <p className="mt-5 border-t border-charcoal-100 pt-3 text-xs text-charcoal-500">
                Show this voucher and a government photo ID at check-in. Issued {issued} (IST) from your Rajgir Marathon account.
              </p>
            </section>

            {/* ------------------------------------------------ receipt */}
            <section aria-labelledby="receipt-title" className="mt-6 rounded-card border border-charcoal-200 bg-white p-6 print:mt-8 print:break-before-page print:border-charcoal-400">
              <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-charcoal-900 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-brand-red">Rajgir Marathon · Tourism</p>
                  <h2 id="receipt-title" className="mt-1 font-barlow text-3xl font-bold uppercase">
                    Payment receipt
                  </h2>
                </div>
                <div className="text-right">
                  <p className="text-xs text-charcoal-500">Receipt no.</p>
                  <p className="font-mono text-lg font-bold">{pay?.receipt ?? b.reference}</p>
                </div>
              </header>

              {pay ? (
                <dl className="mt-4">
                  <Row label="Received from" value={b.guestName ?? "—"} />
                  <Row label="For" value={`${b.packageTitle} · ${b.partnerName} · Ref ${b.reference}`} />
                  <Row label={`Price (${formatInr(b.unitPriceInr)} × ${unitWord(b)}${b.kind === "STAY" ? ` × ${b.nights} night${b.nights === 1 ? "" : "s"}` : ""})`} value={formatInr(subtotal)} />
                  {discount > 0 ? <Row label={`Runner discount (${b.discountPct}%)`} value={`− ${formatInr(discount)}`} /> : null}
                  <Row label="Amount paid" value={formatInr(pay.amountInr)} />
                  <Row label="Paid on" value={pay.paidAt ? formatInstant(pay.paidAt) : "—"} />
                  <Row label="Payment method" value={pay.method ? pay.method.toUpperCase() : "Online (Razorpay)"} />
                  <Row label="Payment ID" value={<span className="font-mono">{pay.paymentId ?? "—"}</span>} />
                  {pay.status !== "PAID" ? (
                    <Row
                      label="Refund"
                      value={pay.status === "REFUNDED" ? `Refunded${pay.refundedAt ? ` on ${formatInstant(pay.refundedAt)}` : ""}${pay.refundReference ? ` (ref ${pay.refundReference})` : ""}` : "Refund in progress"}
                    />
                  ) : null}
                </dl>
              ) : (
                <p className="mt-4 text-sm text-charcoal-600">
                  {b.totalInr < 1 ? "This booking was free: nothing was paid." : "No online payment is recorded for this booking."}
                </p>
              )}
              <p className="mt-5 border-t border-charcoal-100 pt-3 text-xs text-charcoal-500">
                Collected online by the Rajgir Marathon organisers on behalf of {b.partnerName}. The partner&apos;s own taxes and invoice, if any, are issued by
                the partner. This is a computer-generated receipt and needs no signature.
              </p>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
