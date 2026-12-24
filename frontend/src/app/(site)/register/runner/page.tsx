import React, { Suspense } from "react";
import type { Metadata } from "next";
import { getMyRunnerLateAppeals } from "@/app/actions/registerRunner";
import SiteFooter from "@/components/layout/SiteFooter";
import SiteHeader from "@/components/layout/SiteHeader";
import { Notice } from "@/components/ui";
import { guardRegistration } from "@/lib/auth/registrationGate";
import { loadRaceCategories } from "@/lib/raceCategories.server";
import { loadEventInfo } from "@/lib/eventInfo.server";
import RunnerRegistrationWizard from "./RunnerRegistrationWizard";

export const metadata: Metadata = {
  title: "Runner Registration | Rajgir Marathon 2027",
  description: "Register for the Rajgir Marathon 2027. Choose your race, add your details and pay online.",
};

export default async function RunnerRegisterPage({ searchParams }: { searchParams?: Promise<{ distance?: string }> }) {
  const { user, notice } = await guardRegistration("RUNNER", (await searchParams)?.distance);
  if (notice) return notice;

  // Race categories, fees, age limits and registration windows come from the race_categories table
  // (admin console > Events). When no race can be entered right now, the wizard offers only
  // "choose my race later", so people can still register and pick their race from the runner portal.
  const [{ ok, categories }, appeals, event] = await Promise.all([loadRaceCategories(), getMyRunnerLateAppeals(), loadEventInfo()]);

  return (
    <div className="flex min-h-screen w-full flex-col bg-white font-manrope text-charcoal-900">
      <SiteHeader />
      <main className="flex-1 bg-surface-soft">
        {!ok ? (
          <div className="mx-auto w-full max-w-xl px-4 py-16">
            <Notice tone="error" title="Race categories could not be loaded">
              Registration is temporarily unavailable. Please refresh the page in a moment.
            </Notice>
          </div>
        ) : (
          <Suspense fallback={<div className="mx-auto max-w-md py-20 text-center text-sm text-charcoal-500">Loading...</div>}>
            <RunnerRegistrationWizard event={event} user={user} categories={categories} initialAppeals={appeals} />
          </Suspense>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
