"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { LuCalendarCheck, LuSend } from "react-icons/lu";
import { requestTourismBookingAction } from "@/app/actions/tourism";
import { Badge, Button, Field, LinkButton, Notice, Select, TextInput, Textarea } from "@/components/ui";
import type { ApiTourismGuestBooking, ApiTourismPackageDetail } from "@/lib/api";
import { BOOKING_STATUS, addDay, bookingDates, estimatePrice, formatDay, formatInr } from "@/lib/tourismPackages";

/**
 * The booking request form of a package page. Shows only dates that still have places, previews the price, and sends
 * a request. The partner accepts it, then the guest pays from My trips. The API re-checks everything.
 */
export function BookingPanel({
  pkg,
  signedIn,
  defaultName,
  defaultPhone,
  loginHref,
  existingBooking = null,
  isOwner = false,
}: {
  pkg: ApiTourismPackageDetail;
  signedIn: boolean;
  defaultName: string;
  defaultPhone: string;
  loginHref: string;
  existingBooking?: ApiTourismGuestBooking | null;
  isOwner?: boolean;
}) {
  const stay = pkg.kind === "STAY";
  const left = useMemo(() => new Map(pkg.availability.map((a) => [a.date, a.remaining])), [pkg.availability]);
  // A start date needs a place on every night/date it covers.
  const span = stay ? pkg.minNights : pkg.kind === "PACKAGE" ? Math.max(1, pkg.durationNights) : 1;
  const startOptions = useMemo(
    () =>
      pkg.availability
        .filter((a) => Array.from({ length: span }, (_, i) => left.get(addDay(a.date, i)) ?? 0).every((n) => n > 0))
        .map((a) => a.date),
    [pkg.availability, left, span],
  );

  const [startDate, setStartDate] = useState(startOptions[0] ?? "");
  const [nights, setNights] = useState(pkg.minNights);
  const [units, setUnits] = useState(1);
  const [guests, setGuests] = useState(stay ? Math.min(2, pkg.maxGuestsPerUnit) : 1);
  const [guestName, setGuestName] = useState(defaultName);
  const [guestPhone, setGuestPhone] = useState(defaultPhone);
  const [specialRequests, setSpecialRequests] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<ApiTourismGuestBooking | null>(null);

  const endDate = stay && startDate ? addDay(startDate, nights) : undefined;
  // Fewest places left on any date of the selection (and overall totalCapacity if set): the most that can be booked.
  const coveredDays = startDate ? Array.from({ length: stay ? nights : span }, (_, i) => addDay(startDate, i)) : [];
  const totalLeft = pkg.totalRemaining != null ? pkg.totalRemaining : null;
  const maxUnits = Math.min(10, ...coveredDays.map((d) => left.get(d) ?? 0), ...(totalLeft != null ? [totalLeft] : []));
  const estimate = estimatePrice(pkg, { startDate, endDate, units, guests: stay ? guests : units });
  const unitWord = stay ? "room" : "slot";
  const problem =
    totalLeft === 0
      ? "Sold out — no slots left."
      : !startDate
        ? "No dates are available right now."
        : estimate.problem ?? (units > maxUnits ? `Only ${maxUnits} ${unitWord}${maxUnits === 1 ? "" : "s"} left.` : null);

  if (isOwner) {
    return (
      <div className="rounded-card border border-charcoal-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-500">Your listing</p>
          <Badge tone="success">Tour Host</Badge>
        </div>
        <p className="mt-2 text-2xl font-bold text-charcoal-900">
          {formatInr(pkg.priceInr)} <span className="text-sm font-semibold text-charcoal-500">/ {pkg.unitLabel}</span>
        </p>
        <Notice tone="info" title="You own this package" className="mt-4">
          You cannot book your own listing. Manage availability, pricing, and guest bookings from your partner portal.
        </Notice>
        <div className="mt-4 flex flex-col gap-2">
          <LinkButton href="/dashboard/tourism/packages" className="w-full" size="md">
            Manage packages
          </LinkButton>
          <LinkButton href="/dashboard/tourism/bookings" variant="secondary" className="w-full" size="md">
            View bookings
          </LinkButton>
        </div>
      </div>
    );
  }

  if (existingBooking) {
    const st = BOOKING_STATUS[existingBooking.status];
    return (
      <div className="rounded-card border border-charcoal-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-500">Already booked</p>
          <Badge tone={st.tone}>{st.label}</Badge>
        </div>
        <p className="mt-2 font-mono text-xs text-charcoal-500">Ref {existingBooking.reference}</p>
        <p className="mt-1 text-sm font-semibold text-charcoal-900">{bookingDates(existingBooking)}</p>
        <Notice tone="info" title="You already have an active booking for this package" className="mt-4">
          Each account can hold one active booking per package. You can pay, view details, or cancel it from My bookings.
        </Notice>
        <LinkButton href="/dashboard/bookings" className="mt-4 w-full" size="md">
          {existingBooking.canReview && !existingBooking.review ? "Manage or write a review" : "Manage in My bookings"}
        </LinkButton>
      </div>
    );
  }

  if (done) {
    return (
      <div className="rounded-card border border-emerald-200 bg-white p-5 shadow-sm">
        <Notice tone="success" title="Request sent">
          Booking reference <strong>{done.reference}</strong>. {pkg.partner.businessName} will accept or decline it, usually within 48 hours. You&apos;ll get a notification;
          nothing is charged until you pay after they accept.
        </Notice>
        <LinkButton href="/trips" className="mt-4 w-full" size="md">
          Go to My trips
        </LinkButton>
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || problem) return;
    setBusy(true);
    setError(null);
    const res = await requestTourismBookingAction({
      packageId: pkg.id,
      startDate,
      ...(stay ? { endDate, guests } : {}),
      units,
      guestName: guestName.trim(),
      guestPhone: guestPhone.trim(),
      ...(specialRequests.trim() ? { specialRequests: specialRequests.trim() } : {}),
    });
    setBusy(false);
    if (!res.success || !res.data) {
      setError(res.error ?? "We could not send your request.");
      return;
    }
    setDone(res.data);
  };

  return (
    <form onSubmit={submit} className="rounded-card border border-charcoal-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-500">From</p>
      <p className="text-2xl font-bold text-charcoal-900">
        {formatInr(pkg.priceInr)} <span className="text-sm font-semibold text-charcoal-500">/ {pkg.unitLabel}</span>
      </p>
      {pkg.runnerDiscountPct > 0 ? (
        <p className="mt-1 text-xs font-semibold text-emerald-700">{pkg.runnerDiscountPct}% off automatically for runners with a paid race registration.</p>
      ) : null}
      {pkg.totalCapacity != null && pkg.totalRemaining != null ? (
        <div className="mt-2">
          <Badge tone={pkg.totalRemaining === 0 ? "error" : pkg.totalRemaining <= 10 ? "warning" : "info"}>
            {pkg.totalRemaining === 0
              ? "Sold out"
              : `${pkg.totalRemaining} of ${pkg.totalCapacity} total slots left`}
          </Badge>
        </div>
      ) : null}

      {!signedIn ? (
        <div className="mt-5 space-y-3">
          <p className="text-sm text-charcoal-600">Sign in with your Rajgir Marathon account to request this. Runners, volunteers, families and friends are all welcome.</p>
          <LinkButton href={loginHref} size="md" className="w-full">
            Sign in to book
          </LinkButton>
          <p className="text-center text-xs text-charcoal-500">
            New here? <Link href="/join" className="font-semibold text-brand-red hover:underline">Create an account</Link>
          </p>
        </div>
      ) : startOptions.length === 0 ? (
        <Notice tone="warning" title="Fully booked" className="mt-5">
          There are no free dates left for this offer. Check the other stays on the Tourism page.
        </Notice>
      ) : (
        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label={stay ? "Check-in" : "Date"} htmlFor="tb-start" required className={stay ? "" : "col-span-2"}>
              <Select id="tb-start" value={startDate} onChange={(e) => setStartDate(e.target.value)}>
                {startOptions.map((d) => (
                  <option key={d} value={d}>
                    {formatDay(d)} ({left.get(d)} left)
                  </option>
                ))}
              </Select>
            </Field>
            {stay ? (
              <Field label="Nights" htmlFor="tb-nights" required>
                <Select id="tb-nights" value={nights} onChange={(e) => setNights(Number(e.target.value))}>
                  {Array.from({ length: pkg.maxNights - pkg.minNights + 1 }, (_, i) => pkg.minNights + i).map((n) => (
                    <option key={n} value={n}>
                      {n} night{n === 1 ? "" : "s"}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
          </div>
          {stay && endDate ? <p className="-mt-2 text-xs text-charcoal-500">Check-out {formatDay(endDate)}</p> : null}

          <div className="grid grid-cols-2 gap-3">
            <Field label={stay ? "Rooms" : "Slots (quantity)"} htmlFor="tb-units" required className={stay ? "" : "col-span-2"}>
              <Select id="tb-units" value={units} onChange={(e) => setUnits(Number(e.target.value))}>
                {Array.from({ length: Math.max(1, maxUnits) }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </Field>
            {stay ? (
              <Field label="Guests" htmlFor="tb-guests" required>
                <Select id="tb-guests" value={guests} onChange={(e) => setGuests(Number(e.target.value))}>
                  {Array.from({ length: units * pkg.maxGuestsPerUnit }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
          </div>

          <Field label="Lead guest name" htmlFor="tb-name" required>
            <TextInput id="tb-name" value={guestName} onChange={(e) => setGuestName(e.target.value)} maxLength={120} required autoComplete="name" />
          </Field>
          <Field label="Mobile number" htmlFor="tb-phone" required hint="Shared with the partner once they accept your request.">
            <TextInput id="tb-phone" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} inputMode="tel" maxLength={16} required autoComplete="tel" />
          </Field>
          <Field label="Message to the partner (optional)" htmlFor="tb-notes">
            <Textarea id="tb-notes" value={specialRequests} onChange={(e) => setSpecialRequests(e.target.value)} maxLength={500} rows={2} placeholder="Arrival time, dietary needs…" />
          </Field>

          <div className="rounded-btn bg-surface-soft p-3 text-sm">
            <div className="flex justify-between">
              <span className="text-charcoal-600">
                {formatInr(pkg.priceInr)} × {units} {unitWord}
                {units === 1 ? "" : "s"}
                {stay ? ` × ${nights} night${nights === 1 ? "" : "s"}` : ""}
              </span>
              <span className="font-semibold">{formatInr(estimate.subtotal)}</span>
            </div>
            {pkg.runnerDiscountPct > 0 ? <p className="mt-1 text-xs text-emerald-700">Runner discount is applied when you send the request, if eligible.</p> : null}
          </div>

          {problem ? <p className="text-sm font-semibold text-amber-700">{problem}</p> : null}
          {error ? <Notice tone="error">{error}</Notice> : null}

          <Button type="submit" size="md" fullWidth loading={busy} disabled={Boolean(problem)} icon={LuSend}>
            Request to book
          </Button>
          <p className="flex items-start gap-1.5 text-xs text-charcoal-500">
            <LuCalendarCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            Nothing is charged now. The partner confirms availability, then you pay securely online to lock it in.
          </p>
        </div>
      )}
    </form>
  );
}
