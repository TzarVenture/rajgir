import type { Metadata } from "next";
import Link from "next/link";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import { RaceRow } from "@/components/races/RaceRow";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";
import { isPaid } from "@/lib/payments";
import { EVENT, daysToRace, formatClock, formatDate } from "@/lib/event";
import { loadEventInfo } from "@/lib/eventInfo.server";
import { firstStartTime, registerHref } from "@/lib/raceCategory";
import { loadRaceCategories } from "@/lib/raceCategories.server";

export const metadata: Metadata = {
  title: "Races | Rajgir Marathon",
  description: "Every race category, your registration and race-week information for the Rajgir Marathon.",
};

/**
 * Races: the default page after signing in. Race categories (distances, start times, cut-offs, fees, ages, places left)
 * come from the race_categories table; event dates and venues from lib/event.
 */
export default async function RacesPage() {
  const user = await requireUser("/races");
  const ctx = user.role === "RUNNER" ? await authContext() : null;
  const mine = ctx ? await api.registrations.me(ctx) : null;
  // Only a paid entry counts as registered.
  const registeredRunner = Boolean(mine?.success && mine.data?.registered && mine.data.role === "RUNNER" && isPaid(mine.data.status));
  const [{ ok: categoriesOk, categories }, event] = await Promise.all([loadRaceCategories(), loadEventInfo()]);
  // Shortest first, the way a runner scans a list of distances.
  const races = [...categories].sort((a, b) => a.ops.distanceKm - b.ops.distanceKm);
  const someClosed = races.some((c) => !c.bookable);
  const daysLeft = Math.max(0, daysToRace());
  const firstStart = firstStartTime(categories);
  const dayLabel = (iso: string) => formatDate(iso, { weekday: "short", day: "numeric", month: "short", year: undefined });

  return (
    <div className="rd flex min-h-screen flex-col">
      <SiteHeader />
      <main className="rr-page flex-1">
        <div className="rr-wrap">
          <header className="rr-head">
            <div>
              <h1 className="rr-h1">Races</h1>
              <p className="rr-meta">
                {formatDate(EVENT.raceDate, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                <br />
                {EVENT.startFinish}, {EVENT.city}
              </p>
            </div>
            <p className="rr-count">
              <strong>{daysLeft}</strong> {daysLeft === 1 ? "day" : "days"} to go
            </p>
          </header>

          {registeredRunner ? (
            <div className="rr-registered">
              <p>You are registered. Your bib pass, results and training plan are in your dashboard.</p>
              <Link href="/dashboard/runner" className="rd-btn rd-btn-dark">
                Open my dashboard
              </Link>
            </div>
          ) : null}

          {races.length === 0 ? (
            <p className="rr-empty" role={categoriesOk ? "status" : "alert"}>
              {categoriesOk ? "Race categories will be announced soon." : "Race categories could not be loaded right now. Please refresh the page in a moment."}
            </p>
          ) : (
            <section aria-label="Race categories">
              <div className="rr-cols" aria-hidden>
                <span>Race</span>
                <span>Start</span>
                <span>Cut-off</span>
                <span>Min. age</span>
                <span>Fee</span>
              </div>
              <ul className="rr-list">
                {races.map((c) => (
                  <RaceRow key={c.id} race={c} />
                ))}
              </ul>
              {someClosed ? (
                <p className="rr-note">
                  Your race is not open? Register now and{" "}
                  <Link href={registerHref({ distance: "", bookable: false })} className="rd-link">
                    choose it later
                  </Link>
                  .
                </p>
              ) : null}
              {EVENT.schedulesProvisional ? <p className="rr-note">Start times and cut-offs are provisional until the race handbook is published.</p> : null}
            </section>
          )}

          <section className="rr-week" aria-labelledby="race-week">
            <h2 id="race-week" className="rr-h2">
              Race week
            </h2>
            <p className="rr-note" style={{ marginTop: 4 }}>
              Expo at {event.expo.venue}. Start and finish at {EVENT.startFinish}.
            </p>
            <ul className="rr-ruled">
              {event.expo.days.map((d) => (
                <li key={d.date}>
                  <span>Expo and bib collection, {dayLabel(d.date)}</span>
                  <span>{d.hours}</span>
                </li>
              ))}
              <li>
                <span>Race day, {dayLabel(EVENT.raceDate)}</span>
                <span>{firstStart ? `First start ${formatClock(firstStart)}` : "Start times to be announced"}</span>
              </li>
            </ul>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
