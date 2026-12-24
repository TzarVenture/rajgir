"use client";

import React from "react";
import { LuCheck, LuChevronDown } from "react-icons/lu";
import { EVENT, formatClock, formatDate, formatINR, type EventInfo } from "@/lib/event";
import type { RegistrationPhase } from "@/lib/raceCategory";
import type { CategoryRow } from "./formState";

/** The brand red, used until a race is picked. */
export const DEFAULT_ACCENT = "#E31B23";

export function accentOf(category: CategoryRow | null): string {
  return category?.ops.bibColor ?? DEFAULT_ACCENT;
}

export interface PanelProps {
  event: EventInfo;
  category: CategoryRow | null;
  /** Creating a profile without a marathon entry. */
  profileOnly: boolean;
  phase: RegistrationPhase;
  opensAt: string | null;
  /** On the last step the review already lists the expo dates, so the panel leaves them out. */
  hideBibAndKit?: boolean;
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-white/10 pt-3">
      <h3 className="mb-2 text-[13px] font-semibold text-white/55">{title}</h3>
      {children}
    </section>
  );
}

function Row({ label, value, stack }: { label: string; value: React.ReactNode; stack?: boolean }) {
  return (
    <div className={stack ? "py-1 text-sm" : "flex items-baseline justify-between gap-4 py-0.5 text-sm"}>
      <dt className="text-white/60">{label}</dt>
      <dd className={stack ? "font-medium text-white" : "text-right font-medium text-white"}>{value}</dd>
    </div>
  );
}

function statusLine(phase: RegistrationPhase, opensAt: string | null): string {
  switch (phase) {
    case "OPEN":
      return "Marathon registration is open. You can choose your race from your runner portal at any time.";
    case "OPENS_SOON":
      return opensAt ? `Marathon registration opens on ${formatDate(opensAt)}.` : "Marathon registration opens soon.";
    case "CLOSED":
      return "Marathon registration is closed right now.";
    case "ENDED":
      return "This year's race has finished. Your profile will be ready for the next edition.";
    default:
      return "Races have not been announced yet.";
  }
}

/** Everything the runner might want to know while filling in the form: when and where, what is included, bib and kit, cost. */
function PanelBody({ event, category, profileOnly, phase, opensAt, hideBibAndKit }: PanelProps) {
  const marathon = category && !profileOnly;
  return (
    <div className="space-y-3">
      <div>
        <p className="text-base font-semibold text-white">{event.name}</p>
        <p className="mt-0.5 text-[13px] text-white/60">
          {formatDate(EVENT.raceDate, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </p>
        <p className="text-[13px] text-white/60">{EVENT.city}</p>
      </div>

      {marathon ? (
        <>
          <Block title={`Race day, ${category.distance}`}>
            <dl>
              <Row label="Start" value={formatClock(category.ops.startTime)} />
              <Row label="Cut-off" value={category.cutoff} />
              {category.registrationClosesAt ? <Row label="Registration closes" value={formatDate(category.registrationClosesAt)} /> : null}
              <Row stack label="Start and finish" value={EVENT.startFinish} />
              {category.spotsLeft <= 25 ? <Row label="Places left" value={`Only ${category.spotsLeft}`} /> : null}
            </dl>
          </Block>

          {category.inclusions.length ? (
            <Block title="What is included">
              <ul className="space-y-1 text-sm text-white/85">
                {category.inclusions.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <LuCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#4ADE80]" aria-hidden />
                    {item}
                  </li>
                ))}
              </ul>
            </Block>
          ) : null}

          {hideBibAndKit ? null : (
            <Block title="Bib and kit">
              <p className="text-sm text-white/85">{EVENT.bibCollection.summary}</p>
              <ul className="mt-1.5 space-y-0.5 text-[13px] text-white/60">
                {event.expo.days.map((d) => (
                  <li key={d.date}>
                    {formatDate(d.date, { weekday: "short", day: "numeric", month: "short" })}, {d.hours}
                  </li>
                ))}
              </ul>
            </Block>
          )}
        </>
      ) : (
        <>
          <Block title="Your runner profile">
            <ul className="space-y-1 text-sm text-white/85">
              {["Free to create", "Your details are saved for the marathon", "Choose your race later, already filled in"].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <LuCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#4ADE80]" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[13px] text-white/60">{statusLine(phase, opensAt)}</p>
          </Block>
          {phase !== "ENDED" ? (
            <Block title="Race day">
              <dl>
                <Row stack label="Start and finish" value={EVENT.startFinish} />
                <Row stack label="Expo" value={event.expo.venue} />
              </dl>
            </Block>
          ) : null}
        </>
      )}

      <div className="flex items-baseline justify-between border-t border-white/15 pt-4">
        <span className="text-sm text-white/70">{marathon ? "Total, taxes included" : "To pay today"}</span>
        <span className="text-2xl font-semibold tracking-[-0.02em] text-white">{marathon ? formatINR(category.fee) : "Nothing"}</span>
      </div>
    </div>
  );
}

function glow(accent: string) {
  return { backgroundColor: "#111827", backgroundImage: `radial-gradient(120% 60% at 100% 0%, ${accent}80 0%, transparent 60%), radial-gradient(90% 50% at 0% 100%, ${accent}26 0%, transparent 60%)` } as const;
}

/** Left-hand panel on desktop. */
export function EntryPanel(props: PanelProps) {
  return (
    <aside aria-label="Race information" className="hidden rounded-3xl p-6 lg:block" style={glow(accentOf(props.profileOnly ? null : props.category))}>
      <PanelBody {...props} />
    </aside>
  );
}

/** Phones and tablets: the same information, folded away above the form. */
export function EntryBar(props: PanelProps) {
  const { event, category, profileOnly } = props;
  const marathon = category && !profileOnly;
  return (
    <details className="group overflow-hidden rounded-2xl text-white lg:hidden" style={glow(accentOf(profileOnly ? null : category))}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{event.name}</span>
          <span className="block truncate text-xs text-white/60">{marathon ? `${category.distance}, ${formatINR(category.fee)}` : "Runner profile, nothing to pay today"}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-white/80">
          Race details
          <LuChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
        </span>
      </summary>
      <div className="px-4 pb-4">
        <PanelBody {...props} />
      </div>
    </details>
  );
}
