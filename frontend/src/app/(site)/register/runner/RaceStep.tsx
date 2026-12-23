"use client";

import React from "react";
import Link from "next/link";
import { LuCalendarClock, LuCheck, LuCircleCheck, LuFlag, LuUserRound, LuWallet } from "react-icons/lu";
import type { ApiRunnerLateAppeal } from "@/lib/api";
import { appealButtonLabel, appealForCategory, previousAppealNote } from "@/components/registration/LateAppealModal";
import { Button, FieldMessage } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { formatClock, formatDate, formatINR } from "@/lib/event";
import type { RegistrationPhase } from "@/lib/raceCategory";
import type { CategoryRow, FieldErrors } from "./formState";

interface RaceStepProps {
  errors: FieldErrors;
  categories: CategoryRow[];
  appeals: ApiRunnerLateAppeal[];
  phase: RegistrationPhase;
  /** When the first race opens (OPENS_SOON). */
  opensAt: string | null;
  selectedDistance: string;
  /** The runner is creating a profile without a marathon entry (chosen, or the only option). */
  profileOnly: boolean;
  /** A race the runner can pick right now (open, or a late-entry appeal was approved). */
  isSelectable: (c: CategoryRow) => boolean;
  isApproved: (c: CategoryRow) => boolean;
  onChoose: (distance: string) => void;
  onChooseProfileOnly: () => void;
  onAppeal: (c: CategoryRow) => void;
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-charcoal-500">{label}</dt>
      <dd className="text-sm font-semibold text-charcoal-900">{value}</dd>
    </div>
  );
}

/** What the runner is told when the marathon cannot be booked right now. Never an error: saving a profile is the normal path. */
function phaseMessage(phase: RegistrationPhase, opensAt: string | null): { title: string; text: string } | null {
  switch (phase) {
    case "OPENS_SOON":
      return {
        title: opensAt ? `Marathon registration opens on ${formatDate(opensAt)}` : "Marathon registration opens soon",
        text: "Create your runner profile now. When registration opens, choose your race and pay. Your details will already be filled in.",
      };
    case "CLOSED":
      return {
        title: "Marathon registration is closed right now",
        text: "You can still create your runner profile. If you missed the deadline, ask for a late entry on the race below.",
      };
    case "ENDED":
      return {
        title: "This year's Rajgir Marathon has finished",
        text: "Create your runner profile to be ready for the next edition.",
      };
    case "NONE":
      return { title: "Races have not been announced yet", text: "Create your runner profile now and choose your race once registration opens." };
    default:
      return null;
  }
}

/** Today, then later, then the payment: the whole profile-only journey in three short lines. */
function ProfileOnlyCard({ phase }: { phase: RegistrationPhase }) {
  const later = phase === "ENDED" ? "When the next edition opens" : "When registration opens";
  const items = [
    { icon: LuUserRound, when: "Today", text: "Save your details. It takes about two minutes." },
    { icon: LuFlag, when: later, text: "Choose your race from your runner portal. Your details are already filled in." },
    { icon: LuWallet, when: "Then", text: "Pay for your race and your place is confirmed. Nothing to pay today." },
  ];
  return (
    <div className="rounded-2xl border border-charcoal-900 bg-charcoal-900 p-5 text-white">
      <p className="flex items-center gap-2 text-base font-semibold">
        <LuCircleCheck className="h-5 w-5 text-[#4ADE80]" aria-hidden />
        Create my runner profile
      </p>
      <ol className="mt-4 grid gap-4 sm:grid-cols-3">
        {items.map(({ icon: Icon, when, text }) => (
          <li key={when} className="flex gap-3 sm:flex-col sm:gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
              <Icon className="h-4 w-4" aria-hidden />
            </span>
            <span>
              <span className="block text-sm font-semibold">{when}</span>
              <span className="block text-[13px] leading-5 text-white/70">{text}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Step 1. Either pick a race (and pay in the last step), or skip the race and create a profile only. */
export default function RaceStep({
  errors,
  categories,
  appeals,
  phase,
  opensAt,
  selectedDistance,
  profileOnly,
  isSelectable,
  isApproved,
  onChoose,
  onChooseProfileOnly,
  onAppeal,
}: RaceStepProps) {
  const message = phaseMessage(phase, opensAt);
  const open = phase === "OPEN";
  const showRaces = phase !== "ENDED" && categories.length > 0;

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-2xl font-semibold tracking-[-0.01em] text-charcoal-900">{open ? "Choose your race" : "Create your runner profile"}</h2>
          {open ? (
            <button
              type="button"
              onClick={onChooseProfileOnly}
              className="-mx-2 -my-2.5 inline-flex min-h-[44px] shrink-0 items-center rounded-lg px-2 text-sm font-semibold text-charcoal-600 underline-offset-4 hover:text-charcoal-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
            >
              Skip for now
            </button>
          ) : null}
        </div>
        <p className="mt-1 text-sm text-charcoal-600">
          {open ? "Pick the distance you want to run." : "No payment is needed today."}
        </p>
      </div>

      {message ? (
        <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <LuCalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden />
          <div>
            <p className="text-[15px] font-semibold text-charcoal-900">{message.title}</p>
            <p className="mt-0.5 text-sm text-charcoal-700">{message.text}</p>
            {phase === "ENDED" ? (
              <Link href="/results" className="mt-1.5 inline-block text-sm font-semibold text-brand-red hover:underline">
                See the results
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      {!open ? <ProfileOnlyCard phase={phase} /> : null}

      {showRaces ? (
        <div className="space-y-3">
          {!open ? <p className="text-sm font-semibold text-charcoal-700">The races, for reference</p> : null}
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2" aria-label="Races">
            {categories.map((cat) => {
              const appeal = appealForCategory(appeals, cat.id);
              const approved = isApproved(cat);
              const selectable = isSelectable(cat);
              const selected = !profileOnly && selectedDistance === cat.distance && selectable;
              const canAppeal = !cat.bookable && cat.spotsLeft > 0 && phase !== "OPENS_SOON" && !approved;
              const note = canAppeal ? previousAppealNote(appeal) : null;
              const lowPlaces = selectable && cat.spotsLeft <= 25;
              const { bibColor, bibInk } = cat.ops;

              return (
                <li key={cat.id} className="flex flex-col">
                  <div
                    className={cn(
                      "flex flex-1 flex-col overflow-hidden rounded-2xl border bg-white transition-shadow",
                      selected ? "border-transparent shadow-[0_0_0_2px_var(--race),0_10px_24px_rgba(17,24,39,0.12)]" : "border-charcoal-200",
                      selectable && !selected && "hover:shadow-[0_6px_18px_rgba(17,24,39,0.08)]",
                      !selectable && "opacity-70"
                    )}
                    style={{ "--race": bibColor } as React.CSSProperties}
                  >
                    <button
                      type="button"
                      disabled={!selectable}
                      aria-pressed={selected}
                      onClick={() => onChoose(cat.distance)}
                      className="flex flex-1 flex-col text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-red disabled:cursor-not-allowed"
                    >
                      <span
                        className="relative flex items-end justify-between gap-3 px-4 pb-3 pt-10"
                        style={selectable ? { backgroundColor: bibColor, color: bibInk } : { backgroundColor: "#D1D5DB", color: "#4B5563" }}
                      >
                        <span className="text-[38px] font-semibold leading-none tracking-[-0.03em]">{cat.distance}</span>
                        <span className="pb-1 text-lg font-semibold">{formatINR(cat.fee)}</span>
                        {selected ? (
                          <span className="absolute right-3 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-white shadow" style={{ color: bibColor }}>
                            <LuCheck className="h-4 w-4" aria-label="Selected" />
                          </span>
                        ) : null}
                      </span>

                      <span className="flex flex-1 flex-col gap-3 px-4 pb-4 pt-3">
                        <span className="text-[15px] font-semibold text-charcoal-900">{cat.title}</span>
                        <dl className="grid grid-cols-3 gap-2">
                          <Fact label="Start" value={formatClock(cat.ops.startTime)} />
                          <Fact label="Cut-off" value={cat.cutoff} />
                          <Fact label="Min. age" value={`${cat.minAge} yrs`} />
                        </dl>
                        <span className={cn("mt-auto flex items-center gap-1.5 text-[13px] font-medium", approved ? "text-[#15803D]" : lowPlaces ? "text-amber-700" : "text-charcoal-500")}>
                          {approved ? <LuCircleCheck className="h-4 w-4" aria-hidden /> : null}
                          {approved ? "Late entry approved" : (cat.unavailableLabel ?? (lowPlaces ? `Only ${cat.spotsLeft} places left` : "Places available"))}
                        </span>
                      </span>
                    </button>
                    {canAppeal ? (
                      appeal?.status === "PENDING" ? (
                        <p className="px-4 pb-3 text-xs font-medium text-amber-700">Late-entry request is with the organisers.</p>
                      ) : (
                        <div className="flex items-center justify-between gap-2 px-4 pb-3">
                          <span className={cn("text-xs", note?.declined ? "font-medium text-[#DC2626]" : "text-charcoal-500")}>{note?.text ?? "Missed the deadline?"}</span>
                          <Button type="button" size="sm" variant="secondary" onClick={() => onAppeal(cat)}>
                            {appealButtonLabel(appeal)}
                          </Button>
                        </div>
                      )
                    ) : null}
                  </div>

                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      <FieldMessage error={errors.distance} />

      {/* While the marathon is open, skipping it is a clear, equal choice, not a footnote. */}
      {open ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-charcoal-200 bg-white p-4 sm:flex-row sm:items-center sm:gap-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-charcoal-100 text-charcoal-700">
            <LuUserRound className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-charcoal-900">Not ready to pick a race?</p>
            <p className="text-[13px] text-charcoal-500">Create your profile now and choose a race later. Nothing to pay today.</p>
          </div>
          <button
            type="button"
            onClick={onChooseProfileOnly}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-charcoal-300 bg-white px-4 text-sm font-semibold text-charcoal-900 transition-colors hover:border-charcoal-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red sm:w-auto"
          >
            Skip for now
          </button>
        </div>
      ) : null}
    </div>
  );
}
