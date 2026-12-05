import type { Metadata } from "next";
import Link from "next/link";
import { LuArrowRight, LuCalendarDays, LuClock, LuFlag, LuMapPin, LuMegaphone, LuMountain, LuTicket } from "react-icons/lu";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import { Countdown } from "@/components/home/Countdown";
import { Badge, Card, LinkButton, Notice } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { EVENT, formatClock, formatCutoff, formatDate, formatINR } from "@/lib/event";
import { firstStartTime, registerHref } from "@/lib/raceCategory";
import { loadRaceCategories } from "@/lib/raceCategories.server";

export const metadata: Metadata = {
  title: "Races | Rajgir Marathon",
  description: "Every race category, your registration and race-week information for the Rajgir Marathon.",
};

/** Sample announcements until the notice board has a real source. */
const ANNOUNCEMENTS = [
  { title: "Registrations are open for all distances", when: "This week", body: "Early-bird pricing applies for a limited time. Pick your distance and secure your bib." },
  { title: "Training groups starting in Rajgir", when: "Next week", body: "Weekend long runs with local clubs. Open to every registered runner." },
  { title: "Expo and bib collection schedule published", when: "Soon", body: "Collection happens at the expo on the two days before the race. Carry your ID and bib pass." },
];

/**
 * Races: the default page after signing in. Race categories (distances, start times, cut-offs, fees, ages, places left)
 * come from the race_categories table; event dates from lib/event; the announcements and course highlights are SAMPLE content until the real feeds exist.
 */
export default async function RacesPage() {
  const user = await requireUser("/races");
  const registeredRunner = user.role === "RUNNER" && user.status === "ACTIVE";
  const { ok: categoriesOk, categories } = await loadRaceCategories();
  const displayCategories = categories.map((c) => ({ ...c, cutoff: formatCutoff(c.cutoffMinutes) }));
  const firstName = user.name.split(" ")[0];

  return (
    <div className="flex min-h-screen w-full flex-col bg-white font-manrope text-charcoal-900">
      <SiteHeader />
      <main className="flex-1 bg-surface-soft">
        <div className="mx-auto w-full max-w-[1120px] px-4 pb-16 pt-8 sm:px-6 lg:px-8">
          {/* Welcome + countdown */}
          <section className="overflow-hidden rounded-feature border border-[#EFE6D2] bg-gradient-to-br from-[#FFF9EF] via-white to-[#FBF3E0] p-6 sm:p-8">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-xl">
                <Badge tone="heritage">{EVENT.name}</Badge>
                <h1 className="mt-3 font-barlow text-[34px] font-bold uppercase leading-[1.05] tracking-tight text-charcoal-900 sm:text-[46px]">Welcome back, {firstName}</h1>
                <p className="mt-3 text-[15px] leading-relaxed text-charcoal-600">
                  Everything about race day in one place: your distance, start times and what is coming up before the start line at the {EVENT.startFinish}.
                </p>
                <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-charcoal-700">
                  <li className="inline-flex items-center gap-2">
                    <LuCalendarDays className="h-4 w-4 text-[#C78A12]" aria-hidden />
                    {formatDate(EVENT.raceDate, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                  </li>
                  <li className="inline-flex items-center gap-2">
                    <LuMapPin className="h-4 w-4 text-[#C78A12]" aria-hidden />
                    {EVENT.city}
                  </li>
                </ul>
              </div>
              <div className="shrink-0">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-charcoal-500">Race starts in</p>
                <Countdown tone="light" startTime={firstStartTime(categories)} />
              </div>
            </div>
          </section>

          {/* Your race */}
          <section aria-label="Your race" className="mt-6">
            {registeredRunner ? (
              <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-full bg-[#FBF3E0] text-[#B7791F]">
                    <LuTicket className="h-5 w-5" aria-hidden />
                  </span>
                  <div>
                    <p className="font-bold text-charcoal-900">You are registered</p>
                    <p className="text-sm text-charcoal-600">Your bib pass, splits and training plan are in your dashboard.</p>
                  </div>
                </div>
                <LinkButton href="/dashboard/runner" variant="primary" size="md" iconRight={LuArrowRight}>
                  Open my dashboard
                </LinkButton>
              </Card>
            ) : (
              <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-full bg-[#FBF3E0] text-[#B7791F]">
                    <LuFlag className="h-5 w-5" aria-hidden />
                  </span>
                  <div>
                    <p className="font-bold text-charcoal-900">Choose your race</p>
                    <p className="text-sm text-charcoal-600">Pick a distance below and register in a few minutes.</p>
                  </div>
                </div>
                <LinkButton href="/register/runner" variant="primary" size="md" iconRight={LuArrowRight}>
                  Register as a runner
                </LinkButton>
              </Card>
            )}
          </section>

          {/* Categories */}
          <section aria-labelledby="categories" className="mt-10">
            <h2 id="categories" className="font-barlow text-3xl font-bold uppercase tracking-tight text-charcoal-900">
              Race categories
            </h2>
            <p className="mt-1 text-sm text-charcoal-600">Start times and cut-offs are provisional until the race handbook is published.</p>
            {displayCategories.length === 0 ? (
              <Notice tone={categoriesOk ? "info" : "error"} className="mt-5">
                {categoriesOk ? "Race categories will be announced soon." : "Race categories could not be loaded right now. Please refresh the page in a moment."}
              </Notice>
            ) : null}
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {displayCategories.map((c) => {
                return (
                  <Card key={c.id} className="flex flex-col">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-barlow text-4xl font-bold leading-none text-charcoal-900">{c.distance}</p>
                      {c.unavailableLabel ? <Badge tone="error">{c.unavailableLabel}</Badge> : <Badge tone="brand">{c.badge}</Badge>}
                    </div>
                    <p className="mt-2 text-sm font-semibold text-charcoal-800">{c.title}</p>
                    <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <dt className="text-xs uppercase tracking-wider text-charcoal-400">Start</dt>
                        <dd className="mt-0.5 inline-flex items-center gap-1.5 font-semibold text-charcoal-800">
                          <LuClock className="h-4 w-4 text-[#C78A12]" aria-hidden />
                          {formatClock(c.startTime)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs uppercase tracking-wider text-charcoal-400">Cut-off</dt>
                        <dd className="mt-0.5 font-semibold text-charcoal-800">{c.cutoff}</dd>
                      </div>
                      <div>
                        <dt className="text-xs uppercase tracking-wider text-charcoal-400">Min. age</dt>
                        <dd className="mt-0.5 font-semibold text-charcoal-800">{c.minAge}+</dd>
                      </div>
                      <div>
                        <dt className="text-xs uppercase tracking-wider text-charcoal-400">Fee</dt>
                        <dd className="mt-0.5 font-semibold text-charcoal-800">{formatINR(c.fee)}</dd>
                      </div>
                    </dl>
                    <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-charcoal-500">
                      <LuMountain className="h-4 w-4" aria-hidden />
                      {c.elevation}
                    </p>
                    <Link href={registerHref(c)} className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-[#8A5A06] hover:text-[#C78A12]">
                      {c.bookable ? `Register for ${c.distance}` : "Register, choose race later"}
                      <LuArrowRight className="h-4 w-4" aria-hidden />
                    </Link>
                  </Card>
                );
              })}
            </div>
          </section>

          {/* Race week + announcements */}
          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            <section aria-labelledby="race-week">
              <h2 id="race-week" className="font-barlow text-3xl font-bold uppercase tracking-tight text-charcoal-900">
                Race week
              </h2>
              <Card className="mt-4">
                <ol className="space-y-4">
                  {EVENT.expo.days.map((d) => (
                    <li key={d.date} className="flex gap-3">
                      <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#C78A12]" aria-hidden />
                      <div>
                        <p className="font-semibold text-charcoal-900">Expo and bib collection</p>
                        <p className="text-sm text-charcoal-600">
                          {formatDate(d.date, { weekday: "long", day: "numeric", month: "long" })} · {d.hours} · {EVENT.expo.venue}
                        </p>
                      </div>
                    </li>
                  ))}
                  <li className="flex gap-3">
                    <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#E31B23]" aria-hidden />
                    <div>
                      <p className="font-semibold text-charcoal-900">Race day</p>
                      <p className="text-sm text-charcoal-600">
                        {formatDate(EVENT.raceDate, { weekday: "long", day: "numeric", month: "long" })} · {firstStartTime(categories) ? <>first start {formatClock(firstStartTime(categories)!)} · </> : null}{EVENT.startFinish}
                      </p>
                    </div>
                  </li>
                </ol>
              </Card>
            </section>

            <section aria-labelledby="announcements">
              <h2 id="announcements" className="font-barlow text-3xl font-bold uppercase tracking-tight text-charcoal-900">
                Announcements
              </h2>
              <Notice tone="info" className="mt-4">
                Sample announcements. The live notice board is coming soon.
              </Notice>
              <ul className="mt-3 space-y-3">
                {ANNOUNCEMENTS.map((a) => (
                  <li key={a.title}>
                    <Card className="flex gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FBF3E0] text-[#B7791F]">
                        <LuMegaphone className="h-[18px] w-[18px]" aria-hidden />
                      </span>
                      <div>
                        <p className="font-semibold text-charcoal-900">{a.title}</p>
                        <p className="text-xs font-semibold uppercase tracking-wider text-charcoal-400">{a.when}</p>
                        <p className="mt-1 text-sm text-charcoal-600">{a.body}</p>
                      </div>
                    </Card>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
