"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LuCircleCheck } from "react-icons/lu";
import { chooseRunnerRace } from "@/app/actions/registerRunner";
import OrderSummaryCard from "@/app/(site)/register/runner/OrderSummaryCard";
import { LateAppealModal, appealForCategory, isLateAppealApproved, appealButtonLabel, previousAppealNote } from "@/components/registration/LateAppealModal";
import type { ApiRunnerLateAppeal } from "@/lib/api";
import { EVENT, ageOnRaceDay, formatClock, formatCutoff, formatDate } from "@/lib/event";
import { PAY_PAGE } from "@/lib/payments";
import type { RaceCategoryView } from "@/lib/raceCategory";
import { availableAddons } from "@/lib/schemas/runnerRegistration";
import { Badge, Button, Card, ChoiceCard, Field, FieldMessage, Notice, TextInput } from "@/components/ui";

/** Same display rule as the registration form; the API computes the real price. */
function couponDiscount(gross: number, code: string): number {
  if (code === "RAJGIR100") return Math.round(gross * 0.1);
  if (code === "EARLYBIRD") return 200;
  return 0;
}

/**
 * Race picker for a runner who registered with "choose my race later". Their personal details are
 * already saved; here they pick the race (plus add-ons and coupon) and go on to pay, exactly like a
 * runner who chose their race in the registration form.
 */
export function ChooseRaceForm({
  categories,
  dateOfBirth,
  initialAppeals = [],
  registeredCategoryIds = [],
  registeredDistances = [],
}: {
  categories: RaceCategoryView[];
  dateOfBirth: string;
  initialAppeals?: ApiRunnerLateAppeal[];
  registeredCategoryIds?: string[];
  registeredDistances?: string[];
}) {
  const router = useRouter();
  const [appeals, setAppeals] = useState<ApiRunnerLateAppeal[]>(initialAppeals);
  const [appealTarget, setAppealTarget] = useState<{ id: string; distance: string; title: string } | null>(null);
  const age = dateOfBirth ? ageOnRaceDay(dateOfBirth.slice(0, 10)) : 0;
  const isAlreadyRegistered = (c: RaceCategoryView) =>
    registeredCategoryIds.includes(c.id) || registeredDistances.includes(c.distance);
  const isApprovedFor = (c: RaceCategoryView) => !c.bookable && c.spotsLeft > 0 && isLateAppealApproved(appealForCategory(appeals, c.id));
  const canEnter = (c: RaceCategoryView) => !isAlreadyRegistered(c) && (c.bookable || isApprovedFor(c)) && age >= c.minAge;
  const firstChoice = categories.find(canEnter);

  const [selectedDistance, setSelectedDistance] = useState(firstChoice?.distance ?? "");
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [couponCode, setCouponCode] = useState("");
  const [estimatedFinishTime, setEstimatedFinishTime] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const current = categories.find((c) => c.distance === selectedDistance && canEnter(c)) ?? null;
  const addonsTotal = selectedAddons.reduce((sum, id) => sum + (availableAddons.find((a) => a.id === id)?.price ?? 0), 0);
  const discountAmount = couponDiscount((current?.fee ?? 0) + addonsTotal, couponCode);

  const toggleAddon = (id: string) => setSelectedAddons((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const submit = async () => {
    if (!current) {
      setFieldErrors({ distance: "Please choose a race." });
      return;
    }
    const eft = estimatedFinishTime.trim();
    if (current.isTimed && eft) {
      const m = eft.match(/^(\d{1,2}):([0-5]\d)$/);
      if (!m) return setFieldErrors({ estimatedFinishTime: "Use H:MM, for example 2:05." });
      if (Number(m[1]) * 60 + Number(m[2]) > current.cutoffMinutes) {
        return setFieldErrors({ estimatedFinishTime: `That is beyond the ${formatCutoff(current.cutoffMinutes)} cut-off.` });
      }
    }
    setFieldErrors({});
    setError("");
    setSubmitting(true);
    try {
      const result = await chooseRunnerRace({
        distance: current.distance,
        selectedAddons,
        couponCode: couponCode || undefined,
        estimatedFinishTime: current.isTimed ? eft || undefined : undefined,
      });
      if (result.success) {
        // The entry is saved as pending; the next step is paying for it.
        const nextUrl = result.registrationNumber
          ? `${PAY_PAGE}?reg=${encodeURIComponent(result.registrationNumber)}`
          : PAY_PAGE;
        router.push(nextUrl);
        return;
      }
      setError(result.error ?? "We could not save your race. Please try again.");
      if (result.fieldErrors) setFieldErrors(result.fieldErrors);
    } catch {
      setError("A network error occurred. Please check your connection and retry.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {!firstChoice ? (
        <Notice tone="info" title="No race you can enter is open right now">
          {categories.some((c) => c.bookable)
            ? "The races open now have a minimum age above yours on race day. If your date of birth is wrong, update it through the help desk."
            : "Registration for the races is not open at the moment. You can request a late-entry appeal below, or we will notify you when a race opens."}
        </Notice>
      ) : null}

      <div className="grid w-full grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
        <Card className="min-w-0 space-y-5 sm:p-7">
          {error ? <Notice tone="error">{error}</Notice> : null}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2" role="group" aria-label="Race category">
            {categories.map((cat) => {
              const alreadyRegistered = isAlreadyRegistered(cat);
              const appeal = appealForCategory(appeals, cat.id);
              const approved = !alreadyRegistered && isApprovedFor(cat);
              const allowed = canEnter(cat);
              const isSelected = allowed && cat.distance === selectedDistance;
              const status = alreadyRegistered
                ? "Already registered"
                : approved
                  ? isSelected
                    ? "Selected (Late entry approved)"
                    : "Late entry approved — Select"
                  : cat.unavailableLabel ?? (age < cat.minAge ? `Minimum age ${cat.minAge}` : null);
              const canAppeal = !alreadyRegistered && !cat.bookable && cat.spotsLeft > 0 && age >= cat.minAge && !approved;

              return (
                <div key={cat.id} className="flex flex-col gap-2">
                  <ChoiceCard selected={isSelected} disabled={!allowed} onClick={() => setSelectedDistance(cat.distance)}>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <Badge tone={alreadyRegistered ? "success" : approved ? "success" : isSelected ? "brand" : "neutral"}>
                        {alreadyRegistered ? "Registered" : approved ? "Late Entry Approved" : cat.badge}
                      </Badge>
                      <span className="text-xs font-semibold text-charcoal-500">Min age: {cat.minAge}y</span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-barlow text-[40px] font-bold leading-none text-charcoal-900">{cat.distance}</span>
                      <span className="text-lg font-bold text-charcoal-900">₹{cat.fee.toLocaleString("en-IN")}</span>
                    </div>
                    <p className="mt-1 text-sm font-bold text-charcoal-700">{cat.title}</p>
                    <p className="mt-1 text-xs text-charcoal-500">
                      {formatDate(EVENT.raceDate, { year: undefined, weekday: "short" })} · {formatClock(cat.startTime)} · {EVENT.startFinish}
                    </p>
                    <p className={`mt-3 border-t border-charcoal-200 pt-3 text-sm font-semibold ${approved ? "text-[#15803D]" : !allowed ? "text-charcoal-500" : isSelected ? "text-brand-red" : "text-charcoal-600"}`}>
                      {status ?? (isSelected ? "Selected" : cat.spotsLeft <= 25 ? `Only ${cat.spotsLeft} left` : "Select this race")}
                    </p>
                  </ChoiceCard>

                  {canAppeal ? (
                    appeal?.status === "PENDING" ? (
                      <p className="px-1 text-xs font-semibold text-amber-700">Late-entry appeal pending admin review</p>
                    ) : (
                      <div className="flex items-center justify-between gap-2 px-1">
                        {(() => {
                            const note = previousAppealNote(appeal);
                            return note ? (
                              <span className={`text-xs font-medium ${note.declined ? "text-[#DC2626]" : "text-charcoal-600"}`}>{note.text}</span>
                            ) : (
                              <span className="text-xs text-charcoal-500">Missed the deadline?</span>
                            );
                          })()}
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setAppealTarget({ id: cat.id, distance: cat.distance, title: cat.title })}
                        >
                          {appealButtonLabel(appeal)}
                        </Button>
                      </div>
                    )
                  ) : null}
                </div>
              );
            })}
          </div>
        <FieldMessage error={fieldErrors.distance} />

        {current?.isTimed ? (
          <Field
            label="Expected finish time (optional)"
            htmlFor="cr-estimatedFinishTime"
            error={fieldErrors.estimatedFinishTime}
            hint={`H:MM. Cut-off ${formatCutoff(current.cutoffMinutes)}.`}
            className="max-w-xs"
          >
            <TextInput
              id="cr-estimatedFinishTime"
              inputMode="numeric"
              placeholder="H:MM"
              maxLength={5}
              value={estimatedFinishTime}
              onChange={(e) => setEstimatedFinishTime(e.target.value)}
            />
          </Field>
        ) : null}

        <div className="border-t border-charcoal-200 pt-5">
          <p id="cr-addons-label" className="mb-3 text-sm font-bold text-charcoal-900">
            Optional add-ons
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="group" aria-labelledby="cr-addons-label">
            {availableAddons.map((addon) => {
              const checked = selectedAddons.includes(addon.id);
              return (
                <ChoiceCard key={addon.id} selected={checked} onClick={() => toggleAddon(addon.id)}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-charcoal-900">{addon.title}</h3>
                      <p className="text-sm leading-snug text-charcoal-600">{addon.description}</p>
                      <span className="mt-1 block text-sm font-bold text-charcoal-900">+₹{addon.price}</span>
                    </div>
                    <span
                      aria-hidden
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border ${
                        checked ? "border-brand-red bg-brand-red text-white" : "border-charcoal-300 bg-white"
                      }`}
                    >
                      {checked && <LuCircleCheck className="h-3.5 w-3.5" />}
                    </span>
                  </div>
                </ChoiceCard>
              );
            })}
          </div>
        </div>
      </Card>

      <aside className="w-full lg:sticky lg:top-24">
        {current ? (
          <OrderSummaryCard
            categoryTitle={current.title}
            distance={current.distance}
            baseFee={current.fee}
            selectedAddonIds={selectedAddons}
            onRemoveAddon={toggleAddon}
            couponCode={couponCode}
            onApplyCoupon={setCouponCode}
            onRemoveCoupon={() => setCouponCode("")}
            discountAmount={discountAmount}
            currentStep={1}
            totalSteps={1}
            onNextStep={submit}
            isSubmitting={submitting}
            canProceed={Boolean(current)}
            submitLabel="Continue to payment"
          />
        ) : null}
      </aside>
      </div>

      <LateAppealModal
        target={appealTarget}
        onClose={() => setAppealTarget(null)}
        onSubmitted={(appeal) => setAppeals((prev) => [appeal, ...prev.filter((a) => a.categoryId !== appeal.categoryId)])}
      />
    </div>
  );
}
