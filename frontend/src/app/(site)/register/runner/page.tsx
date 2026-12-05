import React, { Suspense } from "react";
import type { Metadata } from "next";
import { LuMapPin } from "react-icons/lu";
import RegistrationPageShell from "@/components/registration/RegistrationPageShell";
import { Badge, Notice } from "@/components/ui";
import { guardRegistration } from "@/lib/auth/registrationGate";
import { loadRaceCategories } from "@/lib/raceCategories.server";
import RunnerRegistrationWizard from "./RunnerRegistrationWizard";

export const metadata: Metadata = {
  title: "Runner Registration | Rajgir Marathon 2027",
  description: "Official runner registration portal for the Rajgir Marathon 2027. Choose your race distance and register online.",
};

export default async function RunnerRegisterPage() {
  const { user, notice } = await guardRegistration("RUNNER");
  if (notice) return notice;

  // Race categories, fees and age limits come from the race_categories table (admin console > Events).
  const { ok, categories } = await loadRaceCategories();
  const open = categories.filter((c) => !c.soldOut);

  return (
    <RegistrationPageShell
      width="wide"
      crumb="Runner"
      title="Runner registration"
      subtitle="Secure your spot in India's premier heritage marathon. Complete the official registration below to receive your personalized RFID race bib."
      eyebrow={
        <Badge tone="heritage">
          <LuMapPin className="h-3 w-3" aria-hidden /> Rajgir, Bihar | November 2027
        </Badge>
      }
    >
      {!ok ? (
        <Notice tone="error" title="Race categories could not be loaded">
          Registration is temporarily unavailable. Please refresh the page in a moment.
        </Notice>
      ) : open.length === 0 ? (
        <Notice tone="info" title={categories.length ? "All races are full" : "Registration is not open yet"}>
          {categories.length
            ? "Every race category has reached its capacity. Please check back later in case places become available."
            : "Race categories have not been announced yet. Please check back soon."}
        </Notice>
      ) : (
        <Suspense fallback={<div className="mx-auto max-w-md py-20 text-center text-sm text-charcoal-500">Loading registration form...</div>}>
          <RunnerRegistrationWizard user={user} categories={categories} />
        </Suspense>
      )}
    </RegistrationPageShell>
  );
}
