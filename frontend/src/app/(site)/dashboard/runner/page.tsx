import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ApiRunnerRegistration } from "@/lib/api";
import { loadRunnerDashboard } from "@/lib/dashboardData";
import { AwaitingRaceOverview } from "@/components/dashboard/runner/RaceNotChosen";
import { loadRaceCategories } from "@/lib/raceCategories.server";
import { RegistrationMissing } from "@/components/dashboard/ActionItems";
import { authContext, requireUser } from "@/lib/auth/session";
import { EVENT, ageCategory, ageOnRaceDay, daysToRace, formatClock, formatDate, nowMs, startDateTime } from "@/lib/event";
import { trainingPlan } from "@/lib/training";
import { runnerRaceDetails } from "@/lib/raceCategory";
import { hhmmToSeconds, computeCertificate } from "@/lib/runnerDashboardHelpers";
import { runnerStage } from "@/lib/runnerStage";
import { PAY_PAGE, isPaid } from "@/lib/payments";
import { ActionRow, PageHeader, Panel, PortalNotice, type JourneyStep } from "@/components/portal/primitives";
import { CourseLine } from "@/components/portal/CourseLine";
import { UpNextPanel } from "@/components/dashboard/runner/UpNextPanel";
import { BibStub } from "@/components/dashboard/runner/BibStub";
import { RaceDayPanel } from "@/components/dashboard/runner/RaceDayPanel";
import { ResultPanel } from "@/components/dashboard/runner/ResultPanel";
import { RaceSwitcher } from "@/components/dashboard/runner/RaceSwitcher";

export const metadata = {
  title: "Runner Overview | Rajgir Marathon 2027",
};

export default async function RunnerDashboard({
  searchParams,
}: {
  searchParams?: Promise<{ reg?: string }>;
}) {
  const user = await requireUser("/dashboard/runner");
  if (user.role !== "RUNNER") redirect("/dashboard");

  const resolvedSearch = searchParams ? await searchParams : undefined;
  const reg = resolvedSearch?.reg;
  const ctx = await authContext();
  const load = ctx
    ? await loadRunnerDashboard(ctx, reg)
    : ({ kind: "error", message: "Your session has expired. Please sign in again." } as const);

  if (load.kind === "not-registered") return <RegistrationMissing roleLabel="Runner" registerHref="/register/runner" />;
  if (load.kind === "awaiting-race") {
    const races = await loadRaceCategories();
    return <AwaitingRaceOverview runner={load.data} categories={races.categories} categoriesLoaded={races.ok} />;
  }
  if (load.kind !== "ok") {
    return (
      <PortalNotice tone="err" title="We could not load your race dashboard">
        {load.kind === "error" ? load.message : "This account holds a different registration."} If this keeps happening, contact{" "}
        {EVENT.contacts.helpEmail}.
      </PortalNotice>
    );
  }

  const r: ApiRunnerRegistration = load.data;
  const limited = load.limited;
  const allRegistrations = r.registrations && r.registrations.length > 0 ? r.registrations : [r];
  // Race details come from the runner's category in the race_categories table.
  const ops = runnerRaceDetails(r).ops;
  const fullName = `${r.firstName} ${r.lastName}`.trim();
  const ageGroup = r.result?.ageCategory ?? ageCategory(r.gender, ageOnRaceDay(r.dateOfBirth), ops.timed);
  const startIso = startDateTime(ops.startTime);
  const gunLabel = formatClock(ops.startTime);
  const now = nowMs();
  const raceOver = now > new Date(startIso).getTime() + ops.cutoffMinutes * 60_000;
  const targetSeconds = ops.timed ? hhmmToSeconds(r.estimatedFinishTime) : null;
  const training = trainingPlan(ops);
  const { certificate } = computeCertificate(r, fullName, ageGroup, ops, raceOver);

  const paid = isPaid(r.paymentStatus);
  const payHref = `${PAY_PAGE}?reg=${encodeURIComponent(r.registrationNumber)}`;
  const expoStart = new Date(`${EVENT.expo.days[0].date}T00:00:00+05:30`).getTime();
  const expoOpenSoon = now >= expoStart - 14 * 86_400_000;
  const expoDays = EVENT.expo.days.map((d) => formatDate(d.date, { year: undefined })).join(" or ");

  const stage = runnerStage({
    paid,
    payHref,
    medicalConfirmed: Boolean(r.medicalUpdatedAt),
    limited,
    kitCollected: Boolean(r.kitCollectedAt),
    expoOpenSoon,
    raceOver,
    hasResult: Boolean(r.result),
    certificateReady: Boolean(certificate),
    expoText: `Pick up at ${EVENT.expo.venue} on ${expoDays}`,
    gunLabel,
    dateLabel: formatDate(EVENT.raceDate, { weekday: "long" }),
  });

  // The race journey: the first unfinished step is the current one.
  const journeyDone = [true, paid, Boolean(r.medicalUpdatedAt) || raceOver, Boolean(r.bibNumber), Boolean(r.kitCollectedAt) || raceOver, Boolean(r.result)];
  const currentIdx = journeyDone.findIndex((d) => !d);
  const stateAt = (i: number): JourneyStep["state"] => (journeyDone[i] ? "done" : i === currentIdx ? "current" : "todo");
  const journey: JourneyStep[] = [
    { key: "reg", label: "Registered", state: stateAt(0) },
    { key: "pay", label: "Payment", state: stateAt(1), href: paid ? undefined : payHref },
    { key: "med", label: "Medical", state: stateAt(2), href: limited ? undefined : "/dashboard/runner/medical" },
    { key: "bib", label: "Bib", state: stateAt(3), href: "/dashboard/runner/bib" },
    { key: "kit", label: "Race kit", state: stateAt(4), href: "/dashboard/runner/bib" },
    { key: "race", label: "Race day", state: stateAt(5), href: "/dashboard/runner/splits" },
  ];

  return (
    <div className="pt-stack" style={{ gap: 20 }}>
      {user.mustChangePassword ? (
        <PortalNotice tone="warn" title="Update your temporary password">
          Your account was created with a password from your organization.{" "}
          <Link href="/dashboard/runner/profile" className="pt-link">
            Change it in Profile and account
          </Link>{" "}
          so your login stays private.
        </PortalNotice>
      ) : null}

      <PageHeader
        title={`Hi, ${r.firstName || fullName}`}
        subtitle={`${r.distance} ${r.raceTitle}`}
        meta={
          allRegistrations.length > 1 ? (
            <RaceSwitcher
              races={allRegistrations.map((e) => ({ registrationNumber: e.registrationNumber, label: e.distance }))}
              active={r.registrationNumber}
            />
          ) : undefined
        }
        actions={
          <Link href="/dashboard/runner/race" className="pt-btn pt-btn--soft">
            Register for another race
          </Link>
        }
      />

      {limited ? (
        <PortalNotice tone="warn" title="Some live features are unavailable right now">
          Your registration is safe. Bib number, kit status, results and medical edits appear here once our race systems finish updating. For
          urgent changes, write to {EVENT.contacts.helpEmail}.
        </PortalNotice>
      ) : null}

      <CourseLine steps={journey} />

      <div className="pt-overview">
        <div className="pt-area-next">
          <UpNextPanel stage={stage} />
        </div>

        <div className="pt-area-bib">
          <BibStub bibNumber={r.bibNumber} bibName={r.bibName} distance={r.distance} color={ops.bibColor} ink={ops.bibInk} />
        </div>

        <div className="pt-area-race">
          {r.result ? (
            <ResultPanel result={r.result} ageGroup={ageGroup} distanceKm={ops.distanceKm} />
          ) : (
            <RaceDayPanel
              dateLabel={formatDate(EVENT.raceDate, { weekday: "short", year: undefined })}
              gunLabel={gunLabel}
              cutoffMinutes={ops.cutoffMinutes}
              daysLeft={raceOver ? 0 : Math.max(0, daysToRace(now))}
              targetFinish={targetSeconds}
            />
          )}
        </div>

        <div className="pt-area-train">
          <Panel flush>
            <ActionRow icon="training" title="Training plan" detail={`${training.totalWeeks} weeks to get ready for the ${r.distance}`} href="/dashboard/runner/training" />
          </Panel>
        </div>
      </div>
    </div>
  );
}
