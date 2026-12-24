"use client";

import React from "react";
import Link from "next/link";
import { LuArrowRight, LuCircleCheck, LuPrinter } from "react-icons/lu";
import { Button, Card, LinkButton } from "@/components/ui";
import { EVENT, formatDate, type EventInfo } from "@/lib/event";

interface SuccessContentProps {
  registration: {
    registration_number: string;
    distance: string;
    race_title: string;
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    bib_name: string;
    blood_group: string;
    tshirt_size: string;
    net_amount: number;
    city: string;
    state: string;
    qr_code_token: string;
    created_at: string;
  };
  /** QR generated on our server (the token is never sent to a third-party QR service). */
  qrDataUrl: string;
  raceDateLabel: string;
  event: EventInfo;
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-charcoal-500">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold text-charcoal-900">{children}</dd>
    </div>
  );
}

/** Shown after a paid registration: what was booked, and the one thing left to do (collect bib and kit at the expo). */
export default function SuccessContent({ registration, qrDataUrl: qrUrl, raceDateLabel, event }: SuccessContentProps) {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="mb-6 text-center">
        <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#DCFCE7] text-[#15803D]">
          <LuCircleCheck className="h-7 w-7" aria-hidden />
        </span>
        <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-charcoal-900 sm:text-[34px]">You are registered, {registration.first_name}</h1>
        <p className="mt-2 text-[15px] text-charcoal-600">
          {registration.distance} {registration.race_title}, {raceDateLabel}, {EVENT.city}.
        </p>
      </div>

      <Card padded={false} className="overflow-hidden break-inside-avoid print:shadow-none print:border-charcoal-300">
        <div id="printable-pass" className="bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b-4 border-brand-red px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <img src="/images/mainLogo.png" alt="Rajgir Marathon" className="h-9 w-auto object-contain" />
              <span className="text-sm font-semibold text-charcoal-900">{event.name}</span>
            </div>
            <div className="text-right">
              <span className="block text-xs text-charcoal-500">Registration number</span>
              <span className="text-lg font-semibold text-brand-red">{registration.registration_number}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 items-center gap-6 px-5 py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-6">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
              <Detail label="Runner">
                {registration.first_name} {registration.last_name}
              </Detail>
              <Detail label="Race">{registration.distance}</Detail>
              <Detail label="Name on bib">{registration.bib_name}</Detail>
              <Detail label="T-shirt size">{registration.tshirt_size}</Detail>
              <Detail label="Fee paid">₹{registration.net_amount.toLocaleString("en-IN")}</Detail>
              <Detail label="Bib number">Given at the expo</Detail>
            </dl>

            <div className="flex flex-col items-center text-center">
              <img src={qrUrl} alt="Registration QR code" className="h-28 w-28 object-contain" />
              <span className="mt-1 text-xs text-charcoal-500">Keep this ready</span>
            </div>
          </div>
        </div>
      </Card>

      <section aria-labelledby="next-heading" className="mt-5 break-inside-avoid rounded-card border border-charcoal-200 bg-white p-5 print:border-charcoal-300">
        <h2 id="next-heading" className="text-base font-semibold text-charcoal-900">
          Next: collect your bib and kit at the expo
        </h2>
        <p className="mt-1 text-sm text-charcoal-600">{event.expo.venue}</p>
        <ul className="mt-2 space-y-0.5 text-sm text-charcoal-700">
          {event.expo.days.map((d) => (
            <li key={d.date}>
              {formatDate(d.date, { weekday: "long", day: "numeric", month: "long" })}, {d.hours}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm font-medium text-charcoal-900">Bring</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-charcoal-700">
          {EVENT.bibCollection.bring.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="mt-3 text-[13px] text-charcoal-600">{EVENT.bibCollection.proxy}</p>
      </section>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3 print:hidden">
        <Button type="button" variant="secondary" size="lg" icon={LuPrinter} onClick={() => window.print()}>
          Print this pass
        </Button>
        <LinkButton href="/dashboard/runner" size="lg" iconRight={LuArrowRight}>
          Go to my dashboard
        </LinkButton>
      </div>
      <p className="mt-4 text-center print:hidden">
        <Link href="/" className="text-sm font-semibold text-brand-red hover:underline">
          Back to home
        </Link>
      </p>
    </div>
  );
}
