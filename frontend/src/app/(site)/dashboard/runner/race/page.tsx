import Link from "next/link";
import { redirect } from "next/navigation";
import { LuArrowLeft, LuFlag } from "react-icons/lu";
import { ChooseRaceForm } from "@/components/dashboard/runner/ChooseRaceForm";
import { getMyRunnerLateAppeals } from "@/app/actions/registerRunner";
import { Notice } from "@/components/ui";
import { authContext, requireUser } from "@/lib/auth/session";
import { loadRunnerDashboard } from "@/lib/dashboardData";
import { EVENT } from "@/lib/event";
import { PAY_PAGE, isPaid } from "@/lib/payments";
import { loadRaceCategories } from "@/lib/raceCategories.server";

export const metadata = {
  title: "Choose your race | Rajgir Marathon 2027",
};

/**
 * Where a runner who registered with "choose my race later" picks their race. Runners who already
 * have a race are sent on (to pay, or to their overview); everyone else to the registration form.
 */
export default async function ChooseRacePage() {
  const user = await requireUser("/dashboard/runner/race");
  if (user.role !== "RUNNER") redirect(user.role ? "/dashboard" : "/register/runner");

  const ctx = await authContext();
  const load = ctx
    ? await loadRunnerDashboard(ctx)
    : ({ kind: "error", message: "Your session has expired. Please sign in again." } as const);

  if (load.kind === "not-registered") redirect("/register/runner");
  if (load.kind !== "awaiting-race" && load.kind !== "ok") {
    return (
      <Notice tone="error" title="We could not load your runner registration">
        {load.kind === "error" ? load.message : "This account holds a different registration."} If this keeps happening, contact{" "}
        {EVENT.contacts.helpEmail}.
      </Notice>
    );
  }

  const existingRegs = load.kind === "ok" ? (load.data.registrations ?? [load.data]) : [];
  const registeredCategoryIds = existingRegs.map((r) => r.raceCategory?.id).filter((id): id is string => Boolean(id));
  const registeredDistances = existingRegs.map((r) => r.distance).filter(Boolean);

  const [{ ok, categories }, appeals] = await Promise.all([loadRaceCategories(), getMyRunnerLateAppeals()]);

  return (
    <div className="space-y-6 lg:space-y-8">
      <div className="border-b border-charcoal-200 pb-5">
        <Link
          href="/dashboard/runner"
          className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-charcoal-600 transition-colors hover:text-brand-red"
        >
          <LuArrowLeft className="h-3.5 w-3.5" aria-hidden />
          <span>Back to Overview Hub</span>
        </Link>
        <h1 className="flex items-center gap-2.5 font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">
          <LuFlag className="h-7 w-7 text-brand-red" aria-hidden />
          <span>{load.kind === "ok" ? "Register for another race" : "Choose your race"}</span>
        </h1>
        <p className="mt-1 text-xs text-charcoal-600 sm:text-sm">
          {load.kind === "ok"
            ? "Your runner profile is already saved. Pick an additional race category, then pay to confirm your place."
            : "Your runner details are already saved. Pick your race, then pay to confirm your place and receive your registration number."}
        </p>
      </div>

      {ok ? (
        <ChooseRaceForm
          categories={categories}
          dateOfBirth={load.data.dateOfBirth}
          initialAppeals={appeals}
          registeredCategoryIds={registeredCategoryIds}
          registeredDistances={registeredDistances}
        />
      ) : (
        <Notice tone="error" title="Race categories could not be loaded">
          Please refresh the page in a moment.
        </Notice>
      )}
    </div>
  );
}
