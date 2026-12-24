"use client";

import React from "react";
import { Checkbox, FieldMessage } from "@/components/ui";
import { EVENT, formatDate, type EventInfo } from "@/lib/event";
import type { CategoryRow, StepProps } from "./formState";

interface ReviewStepProps extends StepProps {
  event: EventInfo;
  participantName: string;
  accountEmail: string;
  accountPhone: string;
  age: number;
  category: CategoryRow | null;
  onEdit: (step: number) => void;
}

function Row({ label, children, onEdit }: { label: string; children: React.ReactNode; onEdit?: () => void }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-charcoal-200 py-3 last:border-b-0 sm:flex-row sm:items-baseline sm:gap-4">
      <dt className="text-sm text-charcoal-500 sm:w-36 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 flex-1 text-sm font-medium text-charcoal-900">{children}</dd>
      {onEdit ? (
        <button type="button" onClick={onEdit} className="self-start text-sm font-semibold text-brand-red hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red">
          Edit
        </button>
      ) : null}
    </div>
  );
}

/** Where and when the bib and kit are handed over, from the one event config. */
function ExpoLines({ event }: { event: EventInfo }) {
  return (
    <>
      <p>
        {EVENT.bibCollection.summary} {event.expo.venue}:
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {event.expo.days.map((d) => (
          <li key={d.date}>
            {formatDate(d.date, { weekday: "short", day: "numeric", month: "short" })}, {d.hours}
          </li>
        ))}
      </ul>
    </>
  );
}

export default function ReviewStep({ event, form, setField, errors, participantName, accountEmail, accountPhone, age, category, onEdit }: ReviewStepProps) {
  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-semibold tracking-[-0.01em] text-charcoal-900">{category ? "Review and pay" : "Review your profile"}</h2>

      <dl className="rounded-card border border-charcoal-200 px-4">
        <Row label="Race" onEdit={() => onEdit(1)}>
          {category ? (
            <>
              {category.distance} {category.title}
            </>
          ) : (
            "Not chosen yet. You will choose it later."
          )}
        </Row>
        <Row label="Runner" onEdit={() => onEdit(2)}>
          {participantName}, {form.gender}, {age} years
          <span className="block text-[13px] font-normal text-charcoal-600">
            {accountEmail}
            {accountPhone ? `, +91 ${accountPhone}` : ""}
          </span>
        </Row>
        <Row label="T-shirt and blood group" onEdit={() => onEdit(2)}>
          Size {form.tshirtSize}, {form.bloodGroup}
        </Row>
        <Row label="Emergency contact" onEdit={() => onEdit(2)}>
          {form.emergencyName} ({form.emergencyRelation}), +91 {form.emergencyPhone}
        </Row>
        <Row label="Name on bib" onEdit={() => onEdit(2)}>
          {form.bibName.trim() || participantName.split(" ")[0].toUpperCase()}
        </Row>
      </dl>

      {/* What happens next: the runner's real questions after the last click. */}
      <section aria-labelledby="rr-next" className="rounded-card bg-surface-soft p-4 text-sm leading-6 text-charcoal-700">
        <h3 id="rr-next" className="mb-1 text-[15px] font-semibold text-charcoal-900">
          What happens next
        </h3>
        {category ? (
          <>
            <p>You pay online and your place in the marathon is confirmed.</p>
            <div className="mt-2">
              <ExpoLines event={event} />
            </div>
            <p className="mt-2">Bring {EVENT.bibCollection.bring[0].charAt(0).toLowerCase() + EVENT.bibCollection.bring[0].slice(1)}.</p>
          </>
        ) : (
          <>
            <p>Your runner profile is saved. Nothing to pay today, and no place in the marathon is held yet.</p>
            <p className="mt-2">When registration opens, choose your race from your runner portal. Your details will already be filled in, and you pay then.</p>
          </>
        )}
      </section>

      <div>
        <Checkbox
          name="waiverAgreed"
          checked={form.waiverAgreed}
          onChange={(e) => setField("waiverAgreed", e.target.checked)}
          aria-invalid={errors.waiverAgreed ? true : undefined}
          aria-describedby={errors.waiverAgreed ? "rr-waiverAgreed-message" : undefined}
        >
          I accept the waiver and event rules. I understand the fee is non-refundable and non-transferable.{" "}
          <span aria-hidden className="text-brand-red">
            *
          </span>
        </Checkbox>
        <FieldMessage id="rr-waiverAgreed-message" error={errors.waiverAgreed} />
        <details className="mt-2 pl-8 text-[13px] leading-5 text-charcoal-600">
          <summary className="cursor-pointer font-medium text-charcoal-700">Read the waiver</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-4">
            <li>I am physically fit and have trained for the distance I am entering.</li>
            <li>Running long distances carries a risk of injury. I release the organisers, sponsors, volunteers and the State of Bihar from claims arising from my participation.</li>
            <li>I allow the medical team to give me emergency treatment if needed.</li>
            <li>My registration fee is non-transferable and non-refundable.</li>
          </ol>
        </details>
      </div>
    </div>
  );
}
