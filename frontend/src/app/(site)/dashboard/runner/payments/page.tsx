import Link from "next/link";
import { redirect } from "next/navigation";
import { LuArrowLeft, LuCalendar, LuClock, LuCreditCard, LuFlag, LuMapPin, LuReceipt } from "react-icons/lu";
import { RegistrationMissing } from "@/components/dashboard/ActionItems";
import { AwaitingRaceOverview } from "@/components/dashboard/runner/RaceNotChosen";
import { Badge, Card, Notice } from "@/components/ui";
import { authContext, requireUser } from "@/lib/auth/session";
import { loadRunnerDashboard } from "@/lib/dashboardData";
import { EVENT, formatClock, formatCutoff, formatDate, formatINR } from "@/lib/event";
import { PAY_PAGE, isPaid } from "@/lib/payments";
import { loadRaceCategories } from "@/lib/raceCategories.server";
import { runnerRaceDetails } from "@/lib/raceCategory";

export const metadata = {
  title: "My Races & Payments | Rajgir Marathon 2027",
};

export default async function RunnerPaymentsPage() {
  const user = await requireUser("/dashboard/runner/payments");
  if (user.role !== "RUNNER") redirect("/dashboard");

  const ctx = await authContext();
  const load = ctx
    ? await loadRunnerDashboard(ctx)
    : ({ kind: "error", message: "Your session has expired. Please sign in again." } as const);

  if (load.kind === "not-registered") return <RegistrationMissing roleLabel="Runner" registerHref="/register/runner" />;
  if (load.kind === "awaiting-race") {
    const races = await loadRaceCategories();
    return <AwaitingRaceOverview runner={load.data} categories={races.categories} categoriesLoaded={races.ok} />;
  }
  if (load.kind !== "ok") {
    return (
      <Notice tone="error" title="We could not load your race registrations">
        {load.kind === "error" ? load.message : "This account holds a different registration."}
      </Notice>
    );
  }

  const primary = load.data;
  const allRegistrations = primary.registrations && primary.registrations.length > 0 ? primary.registrations : [primary];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-charcoal-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link
            href="/dashboard/runner"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-charcoal-600 transition-colors hover:text-brand-red"
          >
            <LuArrowLeft className="h-3.5 w-3.5" aria-hidden />
            <span>Back to Overview Hub</span>
          </Link>
          <h1 className="flex items-center gap-2.5 font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">
            <LuCreditCard className="h-7 w-7 text-brand-red" aria-hidden />
            <span>My Races &amp; Payments</span>
          </h1>
          <p className="mt-1 text-xs text-charcoal-600 sm:text-sm">
            Every race you have registered for, including race date, start time, venue, and payment status.
          </p>
        </div>

        <Link
          href="/dashboard/runner/race"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-btn bg-brand-red px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-red-dark sm:text-sm"
        >
          <LuFlag className="h-4 w-4" aria-hidden />
          <span>Register for another race</span>
        </Link>
      </div>

      <div className="space-y-4">
        {allRegistrations.map((entry) => {
          const ops = runnerRaceDetails(entry).ops;
          const paid = isPaid(entry.paymentStatus);
          const raceDateLabel = formatDate(EVENT.raceDate, { weekday: "long" });
          const startLabel = formatClock(ops.startTime);
          const expoDates = EVENT.expo.days.map((d) => formatDate(d.date, { year: undefined, weekday: "short" })).join(" & ");

          return (
            <Card key={entry.registrationNumber} className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="brand">{entry.distance} {entry.raceTitle}</Badge>
                    <Badge tone={paid ? "success" : "warning"}>{paid ? "Payment Confirmed" : "Payment Pending"}</Badge>
                    <Badge tone={ops.timed ? "info" : "neutral"}>{ops.timed ? "Chip Timed" : "Non-Timed"}</Badge>
                  </div>
                  <p className="mt-2 font-mono text-xs font-semibold text-charcoal-500">
                    Registration #{entry.registrationNumber}
                  </p>
                </div>

                <div className="text-left sm:text-right">
                  <p className="text-xs font-semibold uppercase tracking-wider text-charcoal-500">Total Fee</p>
                  <p className="font-barlow text-2xl font-bold text-charcoal-900">{formatINR(entry.netAmount)}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 rounded-card border border-charcoal-200 bg-charcoal-50/70 p-4 sm:grid-cols-3">
                <div className="flex items-start gap-2.5">
                  <LuCalendar className="mt-0.5 h-4 w-4 shrink-0 text-brand-red" aria-hidden />
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-charcoal-500">Race Date</p>
                    <p className="text-sm font-semibold text-charcoal-900">{raceDateLabel}</p>
                    <p className="text-xs text-charcoal-600">Expo Kit Pickup: {expoDates}</p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <LuClock className="mt-0.5 h-4 w-4 shrink-0 text-brand-red" aria-hidden />
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-charcoal-500">Start Time &amp; Cut-off</p>
                    <p className="text-sm font-semibold text-charcoal-900">Gun Time: {startLabel}</p>
                    <p className="text-xs text-charcoal-600">Cut-off: {formatCutoff(ops.cutoffMinutes)}</p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <LuMapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-red" aria-hidden />
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-charcoal-500">Venue (Where)</p>
                    <p className="text-sm font-semibold text-charcoal-900">{EVENT.startFinish}</p>
                    <p className="text-xs text-charcoal-600">{EVENT.city} · Expo at {EVENT.expo.venue}</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-charcoal-100 pt-3">
                <Link
                  href={`/dashboard/runner?reg=${encodeURIComponent(entry.registrationNumber)}`}
                  className="inline-flex items-center gap-1.5 rounded-btn border border-charcoal-300 bg-white px-3.5 py-2 text-xs font-semibold text-charcoal-800 hover:bg-charcoal-100"
                >
                  <span>View in Overview</span>
                </Link>
                {paid ? (
                  <Link
                    href="/dashboard/runner/invoice"
                    className="inline-flex items-center gap-1.5 rounded-btn border border-charcoal-300 bg-white px-3.5 py-2 text-xs font-semibold text-charcoal-800 hover:bg-charcoal-100"
                  >
                    <LuReceipt className="h-3.5 w-3.5 text-brand-red" aria-hidden />
                    <span>Invoice &amp; Certificate</span>
                  </Link>
                ) : (
                  <Link
                    href={`${PAY_PAGE}?reg=${encodeURIComponent(entry.registrationNumber)}`}
                    className="inline-flex items-center gap-1.5 rounded-btn bg-brand-red px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-brand-red-dark"
                  >
                    <LuCreditCard className="h-3.5 w-3.5" aria-hidden />
                    <span>Pay Now ({formatINR(entry.netAmount)})</span>
                  </Link>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
