import { redirect } from "next/navigation";
import { ChooseRaceForm } from "@/components/dashboard/runner/ChooseRaceForm";
import { getMyRunnerLateAppeals } from "@/app/actions/registerRunner";
import { PageHeader, PortalNotice, PortalLinkButton } from "@/components/portal/primitives";
import { authContext, requireUser } from "@/lib/auth/session";
import { loadRunnerDashboard } from "@/lib/dashboardData";
import { EVENT, formatDate } from "@/lib/event";
import { loadRaceCategories } from "@/lib/raceCategories.server";

export const metadata = {
  title: "Choose your race | Rajgir Marathon 2027",
};

/**
 * Where a runner who registered with "choose my race later" picks their race. Runners who already
 * have a race are sent on (to pay, or to their overview); everyone else to the registration form.
 */
export default async function ChooseRacePage({ searchParams }: { searchParams?: Promise<{ distance?: string }> }) {
  const distance = (await searchParams)?.distance;
  const user = await requireUser("/dashboard/runner/race");
  if (user.role !== "RUNNER") redirect(user.role ? "/dashboard" : "/register/runner");

  const ctx = await authContext();
  const load = ctx
    ? await loadRunnerDashboard(ctx)
    : ({ kind: "error", message: "Your session has expired. Please sign in again." } as const);

  if (load.kind === "not-registered") redirect("/register/runner");
  if (load.kind !== "awaiting-race" && load.kind !== "ok") {
    return (
      <PortalNotice tone="err" title="We could not load your runner registration">
        {load.kind === "error" ? load.message : "This account holds a different registration."} If this keeps happening, contact{" "}
        {EVENT.contacts.helpEmail}.
      </PortalNotice>
    );
  }

  const existingRegs = load.kind === "ok" ? (load.data.registrations ?? [load.data]) : [];
  const managedByOrg = Boolean(load.data.managedByOrg);
  if (managedByOrg) {
    return (
      <div className="pt-stack" style={{ gap: 24 }}>
        <PageHeader
          title="Race registration"
          subtitle="Your race entry and payment are managed by your team, school, or company organiser."
          actions={<PortalLinkButton href="/dashboard/runner" icon="overview">Overview</PortalLinkButton>}
        />
        <PortalNotice tone="info" title="Managed by your organiser">
          Your organiser handles race category registration and payment for your account. Once payment is completed, your bib number and QR pass will appear automatically on your dashboard.
        </PortalNotice>
      </div>
    );
  }
  const registeredCategoryIds = existingRegs.map((r) => r.raceCategory?.id).filter((id): id is string => Boolean(id));
  const registeredDistances = existingRegs.map((r) => r.distance).filter(Boolean);
  const registeredEntries = existingRegs.map((r) => ({
    categoryId: r.raceCategory?.id ?? "",
    distance: r.distance,
    registrationNumber: r.registrationNumber,
    kitCollected: Boolean(r.kitCollectedAt),
    hasResult: Boolean(r.result),
  }));

  const [{ ok, categories }, appeals] = await Promise.all([loadRaceCategories(), getMyRunnerLateAppeals()]);

  return (
    <div className="pt-stack" style={{ gap: 32 }}>
      <PageHeader
        title={load.kind === "ok" ? "Register for another race" : "Choose your race"}
        subtitle={`Race day is ${formatDate(EVENT.raceDate, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}. Pick a race, then pay to confirm your place.`}
        actions={<PortalLinkButton href="/dashboard/runner" icon="overview">Overview</PortalLinkButton>}
      />

      {ok ? (
        <ChooseRaceForm
          categories={categories}
          dateOfBirth={load.data.dateOfBirth}
          initialAppeals={appeals}
          registeredCategoryIds={registeredCategoryIds}
          registeredDistances={registeredDistances}
          registeredEntries={registeredEntries}
          initialDistance={distance}
        />
      ) : (
        <PortalNotice tone="err" title="Race categories could not be loaded">
          Please refresh the page in a moment.
        </PortalNotice>
      )}
    </div>
  );
}
