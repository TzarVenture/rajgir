"use client";

import React from "react";
import { LuShirt } from "react-icons/lu";
import { ChoiceChip, Field, FieldMessage, Label, Select, Textarea, TextInput } from "@/components/ui";
import { EVENT, formatDate } from "@/lib/event";
import { BLOOD_GROUPS, GENDERS, RELATIONS, TSHIRT_SIZES, a11y, type StepProps } from "./formState";

interface DetailsStepProps extends StepProps {
  participantName: string;
  accountEmail: string;
  accountPhone: string;
  age: number;
  minAge: number | null;
  onOpenSizeChart: () => void;
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4 border-0 p-0">
      <legend className="mb-1 text-[15px] font-semibold text-charcoal-900">{title}</legend>
      {children}
    </fieldset>
  );
}

export default function DetailsStep({ form, setField, errors, participantName, accountEmail, accountPhone, age, minAge, onOpenSizeChart }: DetailsStepProps) {
  return (
    <div className="space-y-8">
      <h2 className="text-xl font-semibold text-charcoal-900">Your details</h2>

      <Group title="About you">
        {/* Name, email and mobile come from the account; one quiet line, not a form. */}
        <p className="rounded-btn bg-surface-soft px-3 py-2.5 text-sm text-charcoal-700">
          <span className="font-semibold text-charcoal-900">{participantName || "Your account has no name"}</span>
          <span className="mx-2 text-charcoal-300" aria-hidden>
            |
          </span>
          {accountEmail}
          {accountPhone ? (
            <>
              <span className="mx-2 text-charcoal-300" aria-hidden>
                |
              </span>
              +91 {accountPhone}
            </>
          ) : null}
        </p>
        {errors.identity ? <FieldMessage error={errors.identity} /> : <p className="-mt-2 text-xs text-charcoal-500">Your name must match your photo ID. You will show it when you collect your bib.</p>}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Date of birth"
            htmlFor="rr-dateOfBirth"
            required
            error={errors.dateOfBirth}
            hint={
              form.dateOfBirth && age > 0 ? (
                <>
                  Age on race day ({formatDate(EVENT.raceDate)}): <strong>{age}</strong>
                  {minAge ? ` (minimum ${minAge})` : null}
                </>
              ) : undefined
            }
          >
            <TextInput {...a11y(errors, "dateOfBirth")} type="date" name="dateOfBirth" autoComplete="bday" value={form.dateOfBirth} onChange={(e) => setField("dateOfBirth", e.target.value)} />
          </Field>

          <div>
            <p id="rr-gender-label" className="mb-1.5 text-sm font-semibold text-charcoal-800">
              Gender <span aria-hidden className="text-brand-red">*</span>
            </p>
            <div className="grid grid-cols-3 gap-2" role="group" aria-labelledby="rr-gender-label">
              {GENDERS.map((g) => (
                <ChoiceChip key={g} selected={form.gender === g} onClick={() => setField("gender", g)} className="h-11 px-2">
                  {g}
                </ChoiceChip>
              ))}
            </div>
            <FieldMessage id="rr-gender-message" error={errors.gender} />
          </div>

          <Field label="Blood group" htmlFor="rr-bloodGroup" required error={errors.bloodGroup}>
            <Select {...a11y(errors, "bloodGroup")} name="bloodGroup" value={form.bloodGroup} onChange={(e) => setField("bloodGroup", e.target.value as typeof form.bloodGroup)}>
              <option value="">Select</option>
              {BLOOD_GROUPS.map((bg) => (
                <option key={bg} value={bg}>
                  {bg}
                </option>
              ))}
            </Select>
          </Field>

          <div>
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="rr-tshirtSize" required>
                T-shirt size
              </Label>
              <button
                type="button"
                onClick={onOpenSizeChart}
                className="mb-1.5 inline-flex min-h-[24px] items-center gap-1 rounded-btn text-sm font-semibold text-brand-red hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
              >
                <LuShirt className="h-4 w-4" aria-hidden />
                Size chart
              </button>
            </div>
            <Select {...a11y(errors, "tshirtSize")} name="tshirtSize" value={form.tshirtSize} onChange={(e) => setField("tshirtSize", e.target.value as typeof form.tshirtSize)}>
              <option value="">Select</option>
              {TSHIRT_SIZES.map((sz) => (
                <option key={sz} value={sz}>
                  {sz}
                </option>
              ))}
            </Select>
            <FieldMessage id="rr-tshirtSize-message" error={errors.tshirtSize} />
          </div>
        </div>
      </Group>

      <Group title="Emergency contact">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Name" htmlFor="rr-emergencyName" required error={errors.emergencyName}>
            <TextInput {...a11y(errors, "emergencyName")} name="emergencyName" autoComplete="off" value={form.emergencyName} onChange={(e) => setField("emergencyName", e.target.value)} />
          </Field>
          <Field label="Relationship" htmlFor="rr-emergencyRelation" required>
            <Select id="rr-emergencyRelation" name="emergencyRelation" value={form.emergencyRelation} onChange={(e) => setField("emergencyRelation", e.target.value)}>
              {RELATIONS.map((rel) => (
                <option key={rel} value={rel}>
                  {rel}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Mobile (+91)" htmlFor="rr-emergencyPhone" required error={errors.emergencyPhone}>
            <TextInput
              {...a11y(errors, "emergencyPhone")}
              type="tel"
              inputMode="tel"
              name="emergencyPhone"
              maxLength={10}
              placeholder="10 digits"
              value={form.emergencyPhone}
              onChange={(e) => setField("emergencyPhone", e.target.value.replace(/\D/g, "").slice(0, 10))}
            />
          </Field>
        </div>
        <Field label="Medical conditions or allergies (optional)" htmlFor="rr-medicalNotes" hint="Shared with the race medical team. Leave blank if none.">
          <Textarea id="rr-medicalNotes" name="medicalNotes" rows={2} maxLength={500} value={form.medicalNotes} onChange={(e) => setField("medicalNotes", e.target.value)} className="resize-none" />
        </Field>
      </Group>

      <Group title="Where you run from">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="City" htmlFor="rr-city" required error={errors.city}>
            <TextInput {...a11y(errors, "city")} name="city" autoComplete="address-level2" value={form.city} onChange={(e) => setField("city", e.target.value)} />
          </Field>
          <Field label="State" htmlFor="rr-state" required error={errors.state}>
            <TextInput {...a11y(errors, "state")} name="state" autoComplete="address-level1" value={form.state} onChange={(e) => setField("state", e.target.value)} />
          </Field>
          <Field label="Pincode" htmlFor="rr-pincode" required error={errors.pincode}>
            <TextInput
              {...a11y(errors, "pincode")}
              inputMode="numeric"
              autoComplete="postal-code"
              name="pincode"
              maxLength={6}
              value={form.pincode}
              onChange={(e) => setField("pincode", e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          </Field>
        </div>
        <Field label="Running club (optional)" htmlFor="rr-runningClub" className="sm:max-w-sm">
          <TextInput id="rr-runningClub" name="runningClub" value={form.runningClub} maxLength={64} onChange={(e) => setField("runningClub", e.target.value)} />
        </Field>
      </Group>

      <Group title="Name on your bib">
        <Field
          label="Printed name (optional)"
          htmlFor="rr-bibName"
          error={errors.bibName}
          hint="Up to 16 characters. Your bib number itself is given to you at the expo."
          className="sm:max-w-sm"
        >
          <TextInput
            {...a11y(errors, "bibName")}
            name="bibName"
            maxLength={16}
            value={form.bibName}
            onChange={(e) => setField("bibName", e.target.value.toUpperCase().slice(0, 16))}
            className="font-semibold uppercase"
          />
        </Field>
      </Group>
    </div>
  );
}
