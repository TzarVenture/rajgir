import Link from "next/link";
import { LuArrowRight, LuCalendarClock, LuCircleCheck, LuHeartPulse, LuUserRound } from "react-icons/lu";
import type { ApiRunnerRegistration } from "@/lib/api";
import { formatDate } from "@/lib/event";
import type { RaceCategoryView } from "@/lib/raceCategory";
import { RUNNER_CHOOSE_RACE_PAGE } from "@/lib/payments";
import { Badge, Card, LinkButton, Notice } from "@/components/ui";
import { DetailList } from "@/components/dashboard/DashboardParts";

/**
 * Runner portal screens for a runner who registered with "choose my race later": their details are
 * saved, but there is no race entry (no registration number, bib, invoice or results) until they
 * choose a race on RUNNER_CHOOSE_RACE_PAGE.
 */

/** Shown on race-specific pages (bib, splits, invoice, training) until a race is chosen. */
export function ChooseRaceFirst({ feature }: { feature: string }) {
  return (
    <Card className="mx-auto max-w-xl text-center">
      <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-brand-red-light text-brand-red">
        <LuCalendarClock className="h-7 w-7" aria-hidden />
      </span>
      <h1 className="font-barlow text-[28px] font-bold leading-tight text-charcoal-900">Choose your race first</h1>
      <p className="mt-2 text-sm text-charcoal-600">
        Your runner details are saved. Your {feature} appears here once you have chosen your race and completed the payment.
      </p>
      <div className="mt-6">
        <LinkButton href={RUNNER_CHOOSE_RACE_PAGE} fullWidth iconRight={LuArrowRight}>
          Choose my race
        </LinkButton>
      </div>
    </Card>
  );
}

/** Overview hub for a runner whose race is not chosen yet: the next step, the open races and their saved details. */
export function AwaitingRaceOverview({
  runner,
  categories,
  categoriesLoaded,
}: {
  runner: ApiRunnerRegistration;
  categories: RaceCategoryView[];
  categoriesLoaded: boolean;
}) {
  const open = categories.filter((c) => c.bookable);
  const upcoming = categories.filter((c) => c.registrationState === "NOT_YET_OPEN");

  return (
    <div className="space-y-6 lg:space-y-8">
      <div className="border-b border-charcoal-200 pb-5">
        <Badge tone="heritage">Runner portal</Badge>
        <h1 className="mt-2 font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">Welcome, {runner.firstName || "runner"}</h1>
        <p className="mt-1 text-sm text-charcoal-600">
          You are registered as a runner. Choose your race to get your registration number, bib and race-day details.
        </p>
      </div>

      <Card className="border-brand-red/30 bg-brand-red-light/40">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-charcoal-900">
              <LuCalendarClock className="h-5 w-5 text-brand-red" aria-hidden /> Next step: choose your race
            </h2>
            <p className="mt-1 text-sm text-charcoal-700">
              {!categoriesLoaded
                ? "We could not load the races just now. Please refresh in a moment."
                : open.length > 0
                  ? `${open.length} race${open.length === 1 ? " is" : "s are"} open for registration. Places are given out when you choose, so popular races can fill up.`
                  : upcoming.length > 0
                    ? `Registration opens soon (first race opens ${upcoming[0].unavailableLabel?.replace(/^Opens /, "") ?? "soon"}). We will remind you.`
                    : "No race is open for registration right now. We will remind you as soon as one opens."}
            </p>
          </div>
          {open.length > 0 ? (
            <LinkButton href={RUNNER_CHOOSE_RACE_PAGE} iconRight={LuArrowRight} className="shrink-0">
              Choose my race
            </LinkButton>
          ) : null}
        </div>

        {categories.length > 0 ? (
          <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((c) => (
              <li key={c.id} className="rounded-card border border-charcoal-200 bg-white p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-barlow text-2xl font-bold text-charcoal-900">{c.distance}</span>
                  <span className="text-sm font-bold text-charcoal-900">₹{c.fee.toLocaleString("en-IN")}</span>
                </div>
                <p className="text-sm font-semibold text-charcoal-700">{c.title}</p>
                <p className={`mt-2 text-xs font-semibold ${c.bookable ? "text-[#15803D]" : "text-charcoal-500"}`}>
                  {c.unavailableLabel ?? (c.spotsLeft <= 25 ? `Open - only ${c.spotsLeft} places left` : "Open for registration")}
                </p>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-charcoal-900">
            <LuUserRound className="h-5 w-5 text-brand-red" aria-hidden /> Your saved runner details
          </h2>
          <DetailList
            rows={[
              { label: "Name", value: runner.fullName || `${runner.firstName} ${runner.lastName}`.trim() },
              { label: "Date of birth", value: runner.dateOfBirth ? formatDate(runner.dateOfBirth.slice(0, 10)) : "-" },
              { label: "Name on bib", value: <span className="font-mono">{runner.bibName}</span> },
              { label: "T-shirt size", value: runner.tshirtSize },
              { label: "City", value: [runner.city, runner.state].filter(Boolean).join(", ") },
            ]}
          />
          <Link href="/dashboard/runner/profile" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-red hover:underline">
            Update my details <LuArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </Card>

        <Card>
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-charcoal-900">
            <LuHeartPulse className="h-5 w-5 text-brand-red" aria-hidden /> Emergency and medical
          </h2>
          <DetailList
            rows={[
              { label: "Emergency contact", value: `${runner.emergencyName} (${runner.emergencyRelation})` },
              { label: "Emergency mobile", value: runner.emergencyPhone ? `+91 ${runner.emergencyPhone}` : "-" },
              { label: "Blood group", value: runner.bloodGroup },
            ]}
          />
          <Link href="/dashboard/runner/medical" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-red hover:underline">
            Update medical details <LuArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </Card>
      </div>

      <Notice tone="info" title="How it works">
        <span className="flex flex-col gap-1">
          {[
            "Choose your race here whenever registration is open; add-ons and coupons are applied then.",
            "Pay securely to confirm your place; your registration number is issued straight away.",
            "Your bib, race-day details and results then appear in this portal.",
          ].map((line) => (
            <span key={line} className="flex items-start gap-2">
              <LuCircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" aria-hidden />
              {line}
            </span>
          ))}
        </span>
      </Notice>
    </div>
  );
}
