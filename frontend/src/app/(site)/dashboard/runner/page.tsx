import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LuCalendar, LuFlag, LuIdCard, LuShieldCheck } from "react-icons/lu";
import type { ApiRunnerRegistration } from "@/lib/api";
import { loadRunnerDashboard } from "@/lib/dashboardData";
import { AwaitingRaceOverview } from "@/components/dashboard/runner/RaceNotChosen";
import { loadRaceCategories } from "@/lib/raceCategories.server";
import { RegistrationMissing } from "@/components/dashboard/ActionItems";
import { authContext, requireUser } from "@/lib/auth/session";
import { EVENT, ageCategory, ageOnRaceDay, daysToRace, formatClock, formatDate, nowMs, startDateTime } from "@/lib/event";
import { trainingPlan } from "@/lib/training";
import { runnerRaceDetails } from "@/lib/raceCategory";
import { computeCertificate } from "@/lib/runnerDashboardHelpers";
import { runnerStage } from "@/lib/runnerStage";
import { PAY_PAGE, isPaid } from "@/lib/payments";
import { DashboardHeading, DetailList, SectionCard } from "@/components/dashboard/DashboardParts";
import {
  MiniDonutChart,
  ProgressBarCard,
  QuickActionsCard,
  StepTrackerCard,
} from "@/components/dashboard/overview/OverviewWidgets";
import { BibStub } from "@/components/dashboard/runner/BibStub";
import { RaceSwitcher } from "@/components/dashboard/runner/RaceSwitcher";
import { Badge, Notice, StatCard, buttonClasses } from "@/components/ui";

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
      <Notice tone="error" title="We could not load your race dashboard">
        {load.kind === "error" ? load.message : "This account holds a different registration."} If this keeps happening, contact{" "}
        {EVENT.contacts.helpEmail}.
      </Notice>
    );
  }

  const r: ApiRunnerRegistration = load.data;
  const limited = load.limited;
  const allRegistrations = r.registrations && r.registrations.length > 0 ? r.registrations : [r];
  const ops = runnerRaceDetails(r).ops;
  const fullName = `${r.firstName} ${r.lastName}`.trim();
  const ageGroup = r.result?.ageCategory ?? ageCategory(r.gender, ageOnRaceDay(r.dateOfBirth), ops.timed);
  const startIso = startDateTime(ops.startTime);
  const gunLabel = formatClock(ops.startTime);
  const now = nowMs();
  const raceOver = now > new Date(startIso).getTime() + ops.cutoffMinutes * 60_000;
  const training = trainingPlan(ops);
  const { certificate } = computeCertificate(r, fullName, ageGroup, ops, raceOver);

  const paid = isPaid(r.paymentStatus);
  const payHref = `${PAY_PAGE}?reg=${encodeURIComponent(r.registrationNumber)}`;
  const expoStart = new Date(`${EVENT.expo.days[0].date}T00:00:00+05:30`).getTime();
  const expoOpenSoon = now >= expoStart - 14 * 86_400_000;
  const expoDays = EVENT.expo.days.map((d) => formatDate(d.date, { year: undefined })).join(" or ");
  const daysLeft = raceOver ? 0 : Math.max(0, daysToRace(now));

  const medicalConfirmed =
    Boolean(r.medicalUpdatedAt) ||
    (Boolean(r.bloodGroup?.trim()) &&
      Boolean(r.emergencyName?.trim()) &&
      Boolean(r.emergencyPhone?.trim()));

  const stage = runnerStage({
    paid,
    payHref,
    medicalConfirmed,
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

  const journeyFlags = [
    true,
    paid,
    Boolean(r.bibNumber),
    Boolean(r.result),
  ];
  const stepsDone = journeyFlags.filter(Boolean).length;
  const paidRaces = allRegistrations.filter((e) => isPaid(e.paymentStatus)).length;
  const pendingRaces = Math.max(0, allRegistrations.length - paidRaces);

  return (
    <div className="space-y-6 lg:space-y-8">
      {user.mustChangePassword ? (
        <Notice tone="warning" title="Update your temporary password">
          Your account was created with a temporary password.{" "}
          <Link href="/dashboard/runner/profile" className="font-semibold underline">
            Change it in Profile and account
          </Link>{" "}
          so your login stays private.
        </Notice>
      ) : null}

      {limited ? (
        <Notice tone="warning" title="Some live features are unavailable right now">
          Your registration is safe. Bib number, kit status, results and medical edits appear here once our race systems finish updating.
        </Notice>
      ) : null}

      <DashboardHeading
        eyebrow={
          <>
            <Badge tone="brand">{r.distance} {r.raceTitle}</Badge>
            <Badge tone={paid ? "success" : "warning"}>{paid ? "Confirmed" : "Payment pending"}</Badge>
          </>
        }
        title={`Hi, ${r.firstName || fullName}`}
        subtitle={`Registration #${r.registrationNumber} • Gun time ${gunLabel} • ${formatDate(EVENT.raceDate, { weekday: "short" })}`}
        actions={
          allRegistrations.length > 1 ? (
            <RaceSwitcher
              races={allRegistrations.map((e) => ({ registrationNumber: e.registrationNumber, label: e.distance }))}
              active={r.registrationNumber}
            />
          ) : undefined
        }
      />

      {/* Focused Next Action Banner (Clean light surface matching all portals) */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#e6e6eb] border-l-4 border-l-[#e31b23] bg-white p-4 shadow-[0_1px_2px_rgba(20,20,26,0.04)] sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#e31b23]">Next step</p>
          <p className="mt-1 text-[15px] font-semibold text-[#14141a]">{stage.title}</p>
          <p className="mt-0.5 text-[13px] leading-5 text-[#454552]">{stage.text}</p>
        </div>
        {stage.action ? (
          <Link href={stage.action.href} className={buttonClasses({ variant: "primary", size: "sm" })}>
            {stage.action.label}
          </Link>
        ) : null}
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Races Booked" value={String(allRegistrations.length)} hint={`${paidRaces} paid`} icon={LuFlag} />
        <StatCard label="Days to Race" value={String(daysLeft)} hint={formatDate(EVENT.raceDate, { weekday: "short", year: undefined })} icon={LuCalendar} />
        <StatCard label="Bib Number" value={r.bibNumber || "Pending"} hint={r.kitCollectedAt ? "Kit collected" : "Collect at expo"} icon={LuIdCard} />
        <StatCard label="Payment Status" value={paid ? "Paid" : "Pending"} hint={r.distance} icon={LuShieldCheck} />
      </div>

      {/* Race Lifecycle Step Tracker */}
      <StepTrackerCard
        title="Race Preparation Journey"
        steps={[
          {
            label: "Registered",
            detail: `${r.distance} entry created`,
            state: "done",
            href: "/dashboard/runner/race",
          },
          {
            label: "Payment",
            detail: paid ? "Entry fee confirmed" : "Complete payment to confirm",
            state: paid ? "done" : "active",
            href: paid ? "/dashboard/runner/race" : payHref,
          },
          {
            label: "Bib",
            detail: r.bibNumber ? `Bib #${r.bibNumber} allotted` : "Waiting for allotment",
            state: r.bibNumber ? "done" : paid ? "active" : "upcoming",
            href: "/dashboard/runner/bib",
          },
          {
            label: "Kit & Race Day",
            detail: r.result ? "Result published" : r.kitCollectedAt ? "Kit collected — ready" : `Gun time ${gunLabel}`,
            state: r.result ? "done" : r.kitCollectedAt ? "active" : "upcoming",
            href: r.result ? "/dashboard/runner/splits" : "/dashboard/runner/bib",
          },
        ]}
      />

      {/* Progress & Visual Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <ProgressBarCard
            title="Race Readiness"
            value={stepsDone}
            max={journeyFlags.length}
            color="#e31b23"
            subtitle={`${training.totalWeeks}-week training plan ready for your ${r.distance}`}
          />
          <MiniDonutChart
            title="Registrations Overview"
            centerLabel="Races"
            data={[
              { label: "Paid & confirmed", value: paidRaces, color: "#137a45" },
              { label: "Payment pending", value: pendingRaces, color: "#c78a12" },
            ]}
          />
        </div>

        <BibStub bibNumber={r.bibNumber} bibName={r.bibName} distance={r.distance} color={ops.bibColor} ink={ops.bibInk} />
      </div>

      <QuickActionsCard
        actions={[
          { label: "My Races & Payments", description: "View entries or book another race", href: "/dashboard/runner/race" },
          { label: "Digital Bib Pass", description: "Open QR pass for kit pickup", href: "/dashboard/runner/bib" },
          { label: "Training Plan", description: `${training.totalWeeks}-week schedule`, href: "/dashboard/runner/training" },
          { label: "Medical Profile", description: "Update emergency details", href: "/dashboard/runner/medical" },
        ]}
      />

      {/* Registered Races Summary */}
      <SectionCard title="My Registered Races">
        <DetailList
          rows={allRegistrations.map((entry) => ({
            label: `${entry.distance} (${entry.registrationNumber})`,
            value: isPaid(entry.paymentStatus) ? "Paid & Confirmed" : "Payment Pending",
          }))}
        />
      </SectionCard>
    </div>
  );
}
