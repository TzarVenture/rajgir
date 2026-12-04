"use client";

import Link from "next/link";
import { LuPlus } from "react-icons/lu";
import { EVENT, formatClock, formatDate } from "@/lib/event";
import { firstStartTime, type RaceCategoryView } from "@/lib/raceCategory";
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";

/**
 * Answers use only the event data and routes already on the site (no invented policies).
 * Category facts (which races, minimum ages, start times) come from the database via `categories`.
 */
export function Faq({ categories }: { categories: RaceCategoryView[] }) {
  const ages = categories.map((c) => `${c.distance.replace(/\s*KM$/i, "K")}: ${c.minAge}+`).join(", ");
  const shortest = [...categories].sort((x, y) => x.ops.distanceKm - y.ops.distanceKm)[0];
  const firstGun = firstStartTime(categories);
  const expo = EVENT.expo.days.map((d) => formatDate(d.date, { day: "numeric", month: "short", year: undefined })).join(" and ");

  const items: { q: string; a: React.ReactNode }[] = [
    { q: "How do I register?", a: <>Create an account, choose your role, then complete the registration. Runners pick a category and pay online. Not every role has a fee. See <Link href="/how-it-works" className="rd-link !text-[inherit] underline">how it works</Link> for your role.</> },
    {
      q: "Who can run?",
      a: ages ? (
        <>
          Minimum ages on race day are {ages}.{shortest ? <> Families can run the {shortest.title} ({shortest.distance}) together.</> : null}
        </>
      ) : (
        <>Race categories and age limits will be announced soon.</>
      ),
    },
    { q: "Where and when is the race?", a: <>{formatDate(EVENT.raceDate, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} in {EVENT.city}. The start and finish are at {EVENT.startFinish}{firstGun ? <>; the first race starts at {formatClock(firstGun)}</> : null}. Times are provisional until confirmed.</> },
    { q: "Where is the expo?", a: <>At {EVENT.expo.venue} on {expo}. Opening hours are listed on your dashboard once you register.</> },
    { q: "Can I volunteer or bring my club, company or school?", a: <>Yes. Each has its own sign-up and dashboard. Volunteers attend a briefing at {EVENT.volunteerBriefing.venue}. See <Link href="/how-it-works" className="rd-link !text-[inherit] underline">how it works</Link>.</> },
    { q: "I am visiting Rajgir. Where do I start?", a: <>The <Link href="/tourism" className="rd-link !text-[inherit] underline">tourism guide</Link> covers where to stay, what to see and how to get here.</> },
  ];

  return (
    <section id="faq" className="rd-section scroll-mt-24" aria-labelledby="faq-heading">
      <div className="rd-wrap grid gap-8 lg:grid-cols-[1fr_1.6fr]">
        <div id="faq-heading">
          <SectionHeading eyebrow="Quick answers" title="Good to know" subtitle="Still stuck? Raise a ticket from your dashboard or contact the team." />
          <Link href="/contact" className="rd-btn rd-btn-secondary">
            Contact us
          </Link>
        </div>
        <Reveal>
          <div className="divide-y divide-[var(--rd-line)] rounded-[12px] border border-[var(--rd-line)] bg-white">
            {items.map((it) => (
              <details key={it.q} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-medium text-[var(--rd-ink)] [&::-webkit-details-marker]:hidden">
                  {it.q}
                  <LuPlus className="h-4 w-4 shrink-0 text-[var(--rd-mute)] transition-transform duration-200 group-open:rotate-45" aria-hidden />
                </summary>
                <p className="mt-2 text-[14px] leading-6">{it.a}</p>
              </details>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
