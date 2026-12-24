"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LuArrowLeft, LuArrowRight } from "react-icons/lu";
import { submitRunnerRegistration } from "@/app/actions/registerRunner";
import { LateAppealModal, appealForCategory, isLateAppealApproved } from "@/components/registration/LateAppealModal";
import { Button, Notice } from "@/components/ui";
import type { ApiRunnerLateAppeal } from "@/lib/api";
import { postRegistrationPath } from "@/lib/auth/paths";
import type { AppUser } from "@/lib/auth/session";
import { EVENT, ageOnRaceDay, formatCutoff, formatINR, type EventInfo } from "@/lib/event";
import { RUNNER_CHOOSE_RACE_PAGE, payPageFor } from "@/lib/payments";
import { registrationPhaseOf, type RaceCategoryView, type RegistrationPhase } from "@/lib/raceCategory";
import DetailsStep from "./DetailsStep";
import { STEPS, initialFormState, type CategoryRow, type FieldErrors, type FormState } from "./formState";
import RaceStep from "./RaceStep";
import RegistrationStepper from "./RegistrationStepper";
import { EntryBar, EntryPanel, accentOf } from "./EntryPanel";
import ReviewStep from "./ReviewStep";
import TShirtSizeModal from "./TShirtSizeModal";

interface Props {
  event: EventInfo;
  user?: AppUser;
  /** Race categories from the database (may be empty or none open). Then the runner can only choose their race later. */
  categories: RaceCategoryView[];
  initialAppeals?: ApiRunnerLateAppeal[];
}

/**
 * Runner registration in three steps: race, details, review and pay. The API decides the price, the age check and
 * the place (see runners.service.ts); this form only collects and checks the input first.
 */
export default function RunnerRegistrationWizard({ event, user, categories: categoryList, initialAppeals = [] }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [appeals, setAppeals] = useState<ApiRunnerLateAppeal[]>(initialAppeals);
  const [appealTarget, setAppealTarget] = useState<{ id: string; distance: string; title: string } | null>(null);

  // Name, email and mobile belong to the account; the API binds the registration to it.
  const firstName = user?.firstName?.trim() || "";
  const participantName = user?.name?.trim() || [user?.firstName, user?.lastName].filter(Boolean).join(" ");
  const accountEmail = user?.email || "";
  const accountPhone = user?.phone || "";

  const categories: CategoryRow[] = categoryList.map((c) => ({ ...c, cutoff: formatCutoff(c.cutoffMinutes) }));
  const isApproved = (c: CategoryRow) => !c.bookable && c.spotsLeft > 0 && isLateAppealApproved(appealForCategory(appeals, c.id));
  const isSelectable = (c: CategoryRow) => c.bookable || isApproved(c);
  const bookable = categories.filter(isSelectable);
  // Which situation we are in. Outside OPEN the runner can only create a profile (no race, nothing to pay), which is
  // saved as a draft; later they pick a race from the runner portal with these details already filled in.
  const info = registrationPhaseOf(categories, EVENT.raceDate);
  const phase: RegistrationPhase = info.phase === "ENDED" ? "ENDED" : bookable.length > 0 ? "OPEN" : info.phase;
  const profileForced = phase !== "OPEN";

  // ?distance=21.1 KM (from the home page) picks that race; otherwise the first open one.
  const queryDistance = (searchParams.get("distance") || searchParams.get("dist") || "").trim().toLowerCase();
  const initialCategory =
    (queryDistance && (bookable.find((c) => c.distance.toLowerCase() === queryDistance) ?? bookable.find((c) => c.distance.toLowerCase().startsWith(queryDistance)))) ||
    bookable[0] ||
    null;

  const [step, setStep] = useState(1);
  const [selectedDistance, setSelectedDistance] = useState(initialCategory?.distance ?? "");
  const [skipRace, setSkipRace] = useState<boolean>(searchParams.get("race") === "later");
  const [form, setForm] = useState<FormState>(() => initialFormState(firstName));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [globalError, setGlobalError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sizeChartOpen, setSizeChartOpen] = useState(false);
  // The site header is sticky, so the side panel has to stick below it (its height differs between the public and member headers).
  const [stickyTop, setStickyTop] = useState(96);
  useEffect(() => {
    const header = document.querySelector("header");
    if (!header) return;
    const measure = () => setStickyTop(Math.round((parseFloat(getComputedStyle(header).top) || 0) + header.getBoundingClientRect().height + 16));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  /** Creating a runner profile without a marathon entry: chosen by the runner, or the only option right now. */
  const profileOnly = profileForced || skipRace;
  const category = profileOnly ? null : (bookable.find((c) => c.distance === selectedDistance) ?? null);
  const age = form.dateOfBirth ? ageOnRaceDay(form.dateOfBirth) : 0;

  const setField: <K extends keyof FormState>(key: K, value: FormState[K]) => void = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const clearError = (key: string) =>
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

  const chooseRace = (distance: string) => {
    setSkipRace(false);
    setSelectedDistance(distance);
    clearError("distance");
  };

  const chooseProfileOnly = () => {
    setSkipRace(true);
    clearError("distance");
    setStep(2);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  /** Checks one step. Returns true when it can move on. */
  const validate = (target: number): boolean => {
    const e: FieldErrors = {};

    if (target === 1) {
      if (!profileOnly && !category) e.distance = "Choose a race, or skip the marathon for now.";
    }

    if (target === 2) {
      if (!participantName) e.identity = "Your account has no name. Please contact the help desk.";
      if (!form.dateOfBirth) e.dateOfBirth = "Enter your date of birth.";
      else if (category && age < category.minAge) e.dateOfBirth = `You must be at least ${category.minAge} on race day for the ${category.distance}. You will be ${age}.`;
      if (!form.gender) e.gender = "Select your gender.";
      if (!form.bloodGroup) e.bloodGroup = "Select your blood group.";
      if (!form.tshirtSize) e.tshirtSize = "Select your T-shirt size.";
      if (!form.emergencyName.trim()) e.emergencyName = "Enter an emergency contact name.";
      if (form.emergencyPhone.length !== 10) e.emergencyPhone = "Enter a 10-digit mobile number.";
      else if (form.emergencyPhone === accountPhone) e.emergencyPhone = "Use a different number from your own.";
      if (!form.city.trim()) e.city = "Enter your city.";
      if (!form.state.trim()) e.state = "Enter your state.";
      if (form.pincode.length !== 6) e.pincode = "Enter a 6-digit pincode.";
      if (form.bibName && !/^[A-Za-z0-9 ]+$/.test(form.bibName)) e.bibName = "Use letters, numbers and spaces only.";
    }

    if (target === 3 && !form.waiverAgreed) e.waiverAgreed = "Accept the waiver to register.";

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const goTo = (next: number) => {
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleNext = () => {
    if (!validate(step)) return;
    if (step < STEPS.length) goTo(step + 1);
    else void submit();
  };

  const submit = async () => {
    // Re-check the earlier steps in case the runner edited something and jumped ahead.
    for (const s of [1, 2, 3]) {
      if (!validate(s)) {
        goTo(s);
        return;
      }
    }
    setSubmitting(true);
    setGlobalError("");
    try {
      const details = {
        dateOfBirth: form.dateOfBirth,
        gender: form.gender as "Male" | "Female" | "Other",
        bibName: form.bibName.trim() || undefined,
        bloodGroup: form.bloodGroup as FormState["bloodGroup"] & string,
        tshirtSize: form.tshirtSize as FormState["tshirtSize"] & string,
        emergencyName: form.emergencyName,
        emergencyRelation: form.emergencyRelation,
        emergencyPhone: form.emergencyPhone,
        medicalNotes: form.medicalNotes || undefined,
        city: form.city,
        state: form.state,
        pincode: form.pincode,
        country: "India",
        runningClub: form.runningClub || undefined,
        waiverAgreed: true as const,
      };
      // Prices are not sent: the API works them out from the race.
      const payload =
        profileOnly || !category
          ? { ...details, raceLater: true as const }
          : {
              ...details,
              raceLater: false as const,
              distance: category.distance,
              selectedAddons: [],
            };

      const result = await submitRunnerRegistration(payload);

      if (result.success && result.raceLater) {
        router.push(result.signedIn === false ? postRegistrationPath("RUNNER", false, accountEmail) : RUNNER_CHOOSE_RACE_PAGE);
      } else if (result.success && result.checkoutId) {
        router.push(result.signedIn === false ? postRegistrationPath("RUNNER", false, accountEmail) : payPageFor(result.checkoutId));
      } else {
        setGlobalError(result.error || "We could not save your registration. Please try again.");
        if (result.fieldErrors) setErrors(result.fieldErrors);
      }
    } catch {
      setGlobalError("Something went wrong with the connection. Check it and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const lastStep = step === STEPS.length;
  const nextLabel = lastStep
    ? category
      ? `Pay ${formatINR(category.fee)}`
      : "Save my profile"
    : step === 1
      ? category
        ? `Continue with ${category.distance}`
        : "Continue"
      : "Review";
  const shared = { form, setField, errors };
  const accent = accentOf(category);
  const stepperSteps = [
    { ...STEPS[0], summary: category ? `${category.distance} ${category.title}` : profileOnly ? "Profile only" : undefined },
    { ...STEPS[1], summary: firstName || participantName.split(" ")[0] || undefined },
    profileOnly ? { label: "Review and save", hint: "Confirm" } : { ...STEPS[2] },
  ];
  const panel = {
    event,
    category,
    profileOnly,
    phase,
    opensAt: info.opensAt,
    hideBibAndKit: step === STEPS.length,
  };

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 pb-32 pt-6 sm:px-6 lg:px-8 lg:pb-16">
      <h1 className="sr-only">Runner registration, {event.name}</h1>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-8">
        <div className="hidden lg:sticky lg:block lg:overflow-y-auto lg:rounded-3xl lg:[scrollbar-width:none]" style={{ top: stickyTop, maxHeight: `calc(100vh - ${stickyTop + 16}px)` }}>
          <EntryPanel {...panel} />
        </div>

        <div className="min-w-0 space-y-5">
          <EntryBar {...panel} />
          <RegistrationStepper steps={stepperSteps} current={step} accent={accent} onGo={goTo} />

          {globalError ? <Notice tone="error">{globalError}</Notice> : null}

          <div className="rounded-3xl border border-charcoal-200 bg-white p-5 sm:p-8">
            {step === 1 ? (
              <RaceStep
                errors={errors}
                categories={categories}
                appeals={appeals}
                selectedDistance={selectedDistance}
                phase={phase}
                opensAt={info.opensAt}
                profileOnly={profileOnly}
                isSelectable={isSelectable}
                isApproved={isApproved}
                onChoose={chooseRace}
                onChooseProfileOnly={chooseProfileOnly}
                onAppeal={(c) => setAppealTarget({ id: c.id, distance: c.distance, title: c.title })}
              />
            ) : null}

            {step === 2 ? (
              <DetailsStep
                {...shared}
                participantName={participantName}
                accountEmail={accountEmail}
                accountPhone={accountPhone}
                age={age}
                minAge={category?.minAge ?? null}
                onOpenSizeChart={() => setSizeChartOpen(true)}
              />
            ) : null}

            {step === 3 ? (
              <ReviewStep event={event} {...shared} participantName={participantName} accountEmail={accountEmail} accountPhone={accountPhone} age={age} category={category} onEdit={goTo} />
            ) : null}

            {/* Phones: the action bar stays at the bottom of the screen so Continue is always in reach. */}
            <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-charcoal-200 bg-white/95 px-4 py-3 backdrop-blur lg:static lg:z-auto lg:mt-8 lg:border-0 lg:bg-transparent lg:p-0 lg:pt-2 lg:backdrop-blur-none">
              {step > 1 ? (
                <Button type="button" variant="secondary" size="lg" icon={LuArrowLeft} onClick={() => goTo(step - 1)}>
                  Back
                </Button>
              ) : (
                <Link href="/" className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-charcoal-600 hover:text-charcoal-900">
                  <LuArrowLeft className="h-4 w-4" aria-hidden />
                  Home
                </Link>
              )}
              <Button type="button" size="lg" onClick={handleNext} disabled={submitting} loading={submitting} iconRight={lastStep ? undefined : LuArrowRight} className="min-w-0 flex-1 sm:flex-none lg:min-w-[220px]">
                {submitting ? "Saving" : nextLabel}
              </Button>
            </div>
          </div>
        </div>
      </div>

      <TShirtSizeModal
        isOpen={sizeChartOpen}
        onClose={() => setSizeChartOpen(false)}
        selectedSize={form.tshirtSize}
        onSelectSize={(size) => setField("tshirtSize", size)}
      />

      <LateAppealModal
        target={appealTarget}
        onClose={() => setAppealTarget(null)}
        onSubmitted={(appeal) => setAppeals((prev) => [appeal, ...prev.filter((a) => a.categoryId !== appeal.categoryId)])}
      />
    </div>
  );
}
