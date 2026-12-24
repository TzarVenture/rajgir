"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { chooseRunnerRace, revokeRunnerRace } from "@/app/actions/registerRunner";
import { PortalButton, PortalNotice } from "@/components/portal/primitives";
import { LateAppealModal, appealForCategory, isLateAppealApproved, appealButtonLabel, previousAppealNote } from "@/components/registration/LateAppealModal";
import { Button, Modal, Notice } from "@/components/ui";
import type { ApiRunnerLateAppeal } from "@/lib/api";
import { ageOnRaceDay, formatClock, formatCutoff, formatINR } from "@/lib/event";
import { payPageFor } from "@/lib/payments";
import type { RaceCategoryView } from "@/lib/raceCategory";
import { availableAddons } from "@/lib/schemas/runnerRegistration";

/** Same display rule as the registration form; the API computes the real price. */
function couponDiscount(gross: number, code: string): number {
  if (code === "RAJGIR100") return Math.round(gross * 0.1);
  if (code === "EARLYBIRD") return 200;
  return 0;
}

/** "21.1 KM" -> "21.1" and "KM" for the bib stub. */
function splitDistance(distance: string): { num: string; unit: string } {
  const m = distance.trim().match(/^([\d.,]+)\s*(.*)$/);
  return m ? { num: m[1], unit: m[2] || "KM" } : { num: distance, unit: "" };
}

/**
 * Race picker for a runner who registered with "choose my race later" (or adds another race). Their
 * personal details are already saved; here they pick the race (plus add-ons and a coupon) and go on
 * to pay, exactly like a runner who chose their race in the registration form.
 *
 * Races, fees, ages, times and availability all come from the admin console (race_categories).
 */
export interface RegisteredRaceEntry {
  categoryId: string;
  distance: string;
  registrationNumber: string;
  kitCollected: boolean;
  hasResult: boolean;
}

export function ChooseRaceForm({
  categories,
  dateOfBirth,
  initialAppeals = [],
  registeredCategoryIds = [],
  registeredDistances = [],
  registeredEntries = [],
  initialDistance = "",
}: {
  categories: RaceCategoryView[];
  dateOfBirth: string;
  initialAppeals?: ApiRunnerLateAppeal[];
  registeredCategoryIds?: string[];
  registeredDistances?: string[];
  registeredEntries?: RegisteredRaceEntry[];
  /** The race the runner clicked "Register" on, pre-selected when they can enter it. */
  initialDistance?: string;
}) {
  const router = useRouter();
  const [appeals, setAppeals] = useState<ApiRunnerLateAppeal[]>(initialAppeals);
  const [appealTarget, setAppealTarget] = useState<{ id: string; distance: string; title: string } | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<{ distance: string; title: string; registrationNumber: string } | null>(null);
  const [revokeError, setRevokeError] = useState("");
  const [revoking, startRevoke] = useTransition();

  const findRegisteredEntry = (c: RaceCategoryView) =>
    registeredEntries.find((e) => (e.categoryId && e.categoryId === c.id) || e.distance === c.distance);

  function confirmRevoke() {
    if (!revokeTarget) return;
    setRevokeError("");
    startRevoke(async () => {
      const res = await revokeRunnerRace(revokeTarget.registrationNumber);
      if (!res.success) {
        setRevokeError(res.error ?? "Could not cancel your race registration.");
        return;
      }
      setRevokeTarget(null);
      router.refresh();
    });
  }
  const age = dateOfBirth ? ageOnRaceDay(dateOfBirth.slice(0, 10)) : 0;
  const isAlreadyRegistered = (c: RaceCategoryView) => registeredCategoryIds.includes(c.id) || registeredDistances.includes(c.distance);
  const isApprovedFor = (c: RaceCategoryView) => !c.bookable && c.spotsLeft > 0 && isLateAppealApproved(appealForCategory(appeals, c.id));
  const canEnter = (c: RaceCategoryView) => !isAlreadyRegistered(c) && (c.bookable || isApprovedFor(c)) && age >= c.minAge;
  const firstChoice = categories.find((c) => c.distance === initialDistance && canEnter(c)) ?? categories.find(canEnter);

  const [selectedDistance, setSelectedDistance] = useState(firstChoice?.distance ?? "");
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [couponCode, setCouponCode] = useState("");
  const [couponInput, setCouponInput] = useState("");
  const [couponError, setCouponError] = useState("");
  const [estimatedFinishTime, setEstimatedFinishTime] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const current = categories.find((c) => c.distance === selectedDistance && canEnter(c)) ?? null;
  const chosenAddons = availableAddons.filter((a) => selectedAddons.includes(a.id));
  const addonsTotal = chosenAddons.reduce((sum, a) => sum + a.price, 0);
  const gross = (current?.fee ?? 0) + addonsTotal;
  const discountAmount = couponDiscount(gross, couponCode);
  const total = Math.max(0, gross - discountAmount);

  const toggleAddon = (id: string) => setSelectedAddons((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const applyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    if (couponDiscount(1000, code) > 0) {
      setCouponCode(code);
      setCouponError("");
    } else {
      setCouponError("That code is not valid.");
    }
  };

  const submit = async () => {
    if (!current) {
      setFieldErrors({ distance: "Choose a race to continue." });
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
      if (result.success && result.checkoutId) {
        // Nothing is registered yet; paying does that.
        router.push(payPageFor(result.checkoutId));
        return;
      }
      setError(result.error ?? "We could not save your race. Please try again.");
      if (result.fieldErrors) setFieldErrors(result.fieldErrors);
    } catch {
      setError("A network error occurred. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pt-stack" style={{ gap: 20 }}>
      {!firstChoice ? (
        <PortalNotice tone="info" title="No race you can enter is open right now">
          {categories.some((c) => c.bookable)
            ? "The open races have a minimum age above yours on race day. If your date of birth is wrong, ask the help desk to correct it."
            : "No race is open for registration at the moment. You can ask for late entry below, or we will tell you when a race opens."}
        </PortalNotice>
      ) : null}
      {error ? <PortalNotice tone="err">{error}</PortalNotice> : null}

      <div className="pt-pick-layout">
        <div className="pt-pick-main">
          <fieldset className="pt-pick-set">
            <legend className="pt-pick-h">Race</legend>
            <ul className="pt-pick-list">
              {categories.map((cat) => {
                const registered = isAlreadyRegistered(cat);
                const appeal = appealForCategory(appeals, cat.id);
                const approved = !registered && isApprovedFor(cat);
                const allowed = canEnter(cat);
                const selected = allowed && cat.distance === selectedDistance;
                const { num, unit } = splitDistance(cat.distance);
                const status = registered
                  ? "Already registered"
                  : approved
                    ? "Late entry approved"
                    : (cat.unavailableLabel ?? (age < cat.minAge ? `Minimum age ${cat.minAge}` : null));
                const low = !status && cat.spotsLeft <= Math.max(25, Math.round(cat.capacity * 0.05));
                const canAppeal = !registered && !cat.bookable && cat.spotsLeft > 0 && age >= cat.minAge && !approved;
                const note = canAppeal && appeal?.status !== "PENDING" ? previousAppealNote(appeal) : null;

                return (
                  <li key={cat.id}>
                    <label className="pt-race" data-selected={selected || undefined} data-disabled={!allowed || undefined}>
                      <input
                        type="radio"
                        name="race"
                        className="pt-race__input"
                        checked={selected}
                        disabled={!allowed}
                        onChange={() => setSelectedDistance(cat.distance)}
                        aria-label={`${cat.distance} ${cat.title}`}
                      />
                      <span className="pt-race__stub" style={{ backgroundColor: cat.ops.bibColor, color: cat.ops.bibInk }} aria-hidden>
                        <span className="pt-race__num">{num}</span>
                        <span className="pt-race__unit">{unit}</span>
                      </span>
                      <span className="pt-race__body">
                        <span className="pt-race__title">{cat.title}</span>
                        <span className="pt-race__meta">
                          <span>Starts {formatClock(cat.startTime)}</span>
                          {cat.isTimed && cat.cutoffMinutes > 0 ? <span>Cut-off {formatCutoff(cat.cutoffMinutes)}</span> : null}
                          <span>Age {cat.minAge}+</span>
                        </span>
                      </span>
                      <span className="pt-race__side">
                        <span className="pt-race__fee">{formatINR(cat.fee)}</span>
                        {status ? <span className="pt-race__status">{status}</span> : low ? <span className="pt-race__status pt-race__status--low">Only {cat.spotsLeft} left</span> : null}
                      </span>
                    </label>

                    {registered ? (() => {
                      const entry = findRegisteredEntry(cat);
                      if (!entry) return null;
                      return (
                        <div className="pt-race__appeal">
                          <span>Registered · {entry.registrationNumber}</span>
                          {entry.kitCollected || entry.hasResult ? (
                            <span className="text-xs font-medium text-charcoal-500">
                              {entry.kitCollected ? "Kit collected — cannot cancel" : "Result recorded — cannot cancel"}
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="pt-link"
                              onClick={() => {
                                setRevokeError("");
                                setRevokeTarget({ distance: cat.distance, title: cat.title, registrationNumber: entry.registrationNumber });
                              }}
                            >
                              Cancel Race Registration
                            </button>
                          )}
                        </div>
                      );
                    })() : canAppeal ? (
                      <div className="pt-race__appeal">
                        {appeal?.status === "PENDING" ? (
                          <span>Late-entry request sent. An organizer will review it.</span>
                        ) : (
                          <>
                            {note ? <span>{note.text}</span> : <span>Missed the deadline?</span>}
                            <button type="button" className="pt-link" onClick={() => setAppealTarget({ id: cat.id, distance: cat.distance, title: cat.title })}>
                              {appealButtonLabel(appeal)}
                            </button>
                          </>
                        )}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {fieldErrors.distance ? (
              <p className="pt-pick-err" role="alert">
                {fieldErrors.distance}
              </p>
            ) : null}
          </fieldset>

          {current?.isTimed ? (
            <div className="pt-pick-field">
              <label htmlFor="cr-estimatedFinishTime" className="pt-pick-label">
                Expected finish time <span>Optional, H:MM. Cut-off {formatCutoff(current.cutoffMinutes)}.</span>
              </label>
              <input
                id="cr-estimatedFinishTime"
                className="pt-input"
                inputMode="numeric"
                placeholder="H:MM"
                maxLength={5}
                value={estimatedFinishTime}
                onChange={(e) => setEstimatedFinishTime(e.target.value)}
                aria-invalid={fieldErrors.estimatedFinishTime ? true : undefined}
              />
              {fieldErrors.estimatedFinishTime ? (
                <p className="pt-pick-err" role="alert">
                  {fieldErrors.estimatedFinishTime}
                </p>
              ) : null}
            </div>
          ) : null}

          <fieldset className="pt-pick-set">
            <legend className="pt-pick-h">
              Extras <span>Optional</span>
            </legend>
            <ul className="pt-pick-list">
              {availableAddons.map((addon) => (
                <li key={addon.id}>
                  <label className="pt-extra">
                    <input type="checkbox" className="pt-extra__input" checked={selectedAddons.includes(addon.id)} onChange={() => toggleAddon(addon.id)} />
                    <span className="pt-extra__body">
                      <span className="pt-extra__title">{addon.title}</span>
                      <span className="pt-extra__text">{addon.description}</span>
                    </span>
                    <span className="pt-extra__price">+{formatINR(addon.price)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        </div>

        <aside className="pt-summary" aria-label="Your entry">
          <h2 className="pt-summary__title">Your entry</h2>
          {current ? (
            <>
              <dl className="pt-summary__lines">
                <div>
                  <dt>
                    {current.distance} {current.title}
                  </dt>
                  <dd>{formatINR(current.fee)}</dd>
                </div>
                {chosenAddons.map((a) => (
                  <div key={a.id}>
                    <dt>{a.title}</dt>
                    <dd>{formatINR(a.price)}</dd>
                  </div>
                ))}
                {discountAmount > 0 ? (
                  <div>
                    <dt>Coupon {couponCode}</dt>
                    <dd>-{formatINR(discountAmount)}</dd>
                  </div>
                ) : null}
              </dl>
              <p className="pt-summary__total">
                <span>Total</span>
                <strong>{formatINR(total)}</strong>
              </p>
              <p className="pt-summary__note">Taxes included.</p>

              {couponCode ? (
                <p className="pt-summary__coupon">
                  Coupon {couponCode} applied.{" "}
                  <button
                    type="button"
                    className="pt-link"
                    onClick={() => {
                      setCouponCode("");
                      setCouponInput("");
                    }}
                  >
                    Remove
                  </button>
                </p>
              ) : (
                <details className="pt-summary__coupon">
                  <summary>Have a coupon code?</summary>
                  <div className="pt-summary__couponrow">
                    <input
                      className="pt-input"
                      aria-label="Coupon code"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          applyCoupon();
                        }
                      }}
                    />
                    <PortalButton onClick={applyCoupon}>Apply</PortalButton>
                  </div>
                  {couponError ? (
                    <p className="pt-pick-err" role="alert">
                      {couponError}
                    </p>
                  ) : null}
                </details>
              )}
            </>
          ) : (
            <p className="pt-summary__note">Choose a race to see the price.</p>
          )}
          <PortalButton variant="primary" className="pt-summary__cta" onClick={submit} disabled={!current || submitting}>
            {submitting ? "Saving your race" : "Continue to payment"}
          </PortalButton>
        </aside>
      </div>

      <LateAppealModal
        target={appealTarget}
        onClose={() => setAppealTarget(null)}
        onSubmitted={(appeal) => setAppeals((prev) => [appeal, ...prev.filter((a) => a.categoryId !== appeal.categoryId)])}
      />

      <Modal
        open={Boolean(revokeTarget)}
        onClose={() => !revoking && setRevokeTarget(null)}
        title="Cancel race registration?"
      >
        {revokeTarget ? (
          <div className="space-y-4">
            <Notice tone="warning" title="Your slot will be released">
              Cancelling <strong>{revokeTarget.distance} {revokeTarget.title}</strong> ({revokeTarget.registrationNumber}) frees your race category slot immediately (allowed even after payment, before kit collection). Your personal and medical details stay saved so you can pick another race or request a late entry.
            </Notice>
            {revokeError ? (
              <Notice tone="error" title="Could not cancel registration">
                {revokeError}
              </Notice>
            ) : null}
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-charcoal-200 pt-3">
              <Button type="button" variant="secondary" size="md" onClick={() => setRevokeTarget(null)} disabled={revoking}>
                Keep Registration
              </Button>
              <Button type="button" variant="primary" size="md" loading={revoking} disabled={revoking} onClick={confirmRevoke}>
                Yes, Cancel race registration
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
