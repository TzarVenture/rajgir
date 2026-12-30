import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LuArrowLeft, LuUserRound, LuBadgeCheck } from "react-icons/lu";
import { api, type ApiRunnerRegistration } from "@/lib/api";
import { loadRunnerDashboard } from "@/lib/dashboardData";
import { RegistrationMissing } from "@/components/dashboard/ActionItems";
import { authContext, requireUser } from "@/lib/auth/session";
import { EVENT } from "@/lib/event";
import { Badge, Notice } from "@/components/ui";
import { ProfilePhotoCard } from "@/components/profile/ProfilePhotoCard";
import { RunnerProfileHub } from "@/components/dashboard/runner/RunnerProfileHub";

export const metadata = {
  title: "Profile & Account Settings | Rajgir Marathon 2027",
};

export default async function RunnerProfilePage() {
  const user = await requireUser("/dashboard/runner/profile");
  if (user.role !== "RUNNER") redirect("/dashboard");

  const ctx = await authContext();
  const [load, eventRes] = await Promise.all([
    ctx
      ? loadRunnerDashboard(ctx)
      : Promise.resolve({ kind: "error", message: "Your session has expired. Please sign in again." } as const),
    api.content.event().catch(() => null),
  ]);
  const bibPrintCutoffDate = eventRes?.success ? (eventRes.data?.bibPrintCutoffDate ?? null) : null;
  const cutoffPassed = Boolean(
    bibPrintCutoffDate && /^\d{4}-\d{2}-\d{2}$/.test(bibPrintCutoffDate) && new Date().getTime() > new Date(`${bibPrintCutoffDate}T23:59:59.999+05:30`).getTime(),
  );

  if (load.kind === "not-registered") return <RegistrationMissing roleLabel="Runner" registerHref="/register/runner" />;
  if (load.kind !== "ok" && load.kind !== "awaiting-race") {
    return (
      <Notice tone="error" title="We could not load your profile details">
        {load.kind === "error" ? load.message : "This account holds a different registration."} If this keeps happening, contact{" "}
        {EVENT.contacts.helpEmail}.
      </Notice>
    );
  }

  const r: ApiRunnerRegistration = load.data;
  const limited = load.kind === "ok" && load.limited;
  // Runner who chose "pick my race later": details saved, no race or registration number yet.
  const raceChosen = load.kind === "ok";

  return (
    <div className="space-y-6 lg:space-y-8">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-charcoal-200 pb-5">
        <div>
          <h1 className="font-barlow text-2xl sm:text-3xl font-bold text-charcoal-900 flex items-center gap-2.5">
            <LuUserRound className="h-7 w-7 text-brand-red" aria-hidden />
            <span>Runner Profile & Account Settings</span>
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-charcoal-600">
            View and edit your personal athlete details, update account password, and manage registration preferences.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {raceChosen ? (
            <Badge tone="success">
              <LuBadgeCheck className="h-3.5 w-3.5" aria-hidden /> Registered Runner
            </Badge>
          ) : null}
        </div>
      </div>

      {limited ? (
        <Notice tone="warning" title="Offline preview mode">
          Some edit capabilities are running in preview mode while backend systems synchronize. Changes will take effect once connectivity is restored.
        </Notice>
      ) : null}

      {/* Main Interactive Hub */}
      <ProfilePhotoCard name={user.name} avatarUrl={user.avatarUrl} />
      <RunnerProfileHub
        initial={{
          firstName: r.firstName,
          lastName: r.lastName,
          email: r.email,
          phone: r.phone,
          bibName: r.bibName,
          tshirtSize: r.tshirtSize,
          city: r.city,
          state: r.state,
          pincode: r.pincode,
          country: r.country || "India",
          runningClub: r.runningClub || "",
          registrationNumber: raceChosen ? r.registrationNumber : "not issued yet",
          distance: raceChosen ? r.distance : "Race not chosen yet",
          raceTitle: raceChosen ? r.raceTitle : "",
          dateOfBirth: r.dateOfBirth,
          gender: r.gender,
        }}
        readOnly={limited}
        bibPrintCutoffDate={bibPrintCutoffDate}
        cutoffPassed={cutoffPassed}
        kitCollected={Boolean(r.kitCollectedAt)}
      />
    </div>
  );
}
