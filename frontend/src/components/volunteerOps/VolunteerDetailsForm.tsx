"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { staffUpdateVolunteerAction, updateMyVolunteerDetailsAction } from "@/app/actions/volunteerOps";
import { Button, Checkbox, ChoiceChip, Field, Notice, Select, TextInput } from "@/components/ui";
import type { ApiVolunteer, ApiVolunteerSelfEdit } from "@/lib/api";
import { AVAILABILITY_SLOTS, TSHIRT_SIZES, VOLUNTEER_ROLES } from "./labels";

/**
 * Edit a volunteer's details. The volunteer uses it on their application page (the preferred role only while the
 * application is pending); staff use it on the volunteer's admin page (with a version check). The other side sees
 * what changed in the thread.
 */
export function VolunteerDetailsForm({ volunteer, viewer, onDone }: { volunteer: ApiVolunteer; viewer: "volunteer" | "staff"; onDone?: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState({
    tShirtSize: volunteer.tShirtSize ?? "M",
    emergencyContactName: volunteer.emergencyContactName ?? "",
    emergencyContactPhone: volunteer.emergencyContactPhone ?? "",
    availability: volunteer.availability ?? [],
    rolePreference: volunteer.rolePreference ?? "",
    languagesSpoken: volunteer.languagesSpoken ?? "",
    dietaryRestrictions: volunteer.dietaryRestrictions ?? "",
    medicalCertification: Boolean(volunteer.medicalCertification),
  });
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const roleLocked = viewer === "volunteer" && (volunteer.status ?? "pending") !== "pending";
  const sizes = TSHIRT_SIZES.includes(form.tShirtSize as (typeof TSHIRT_SIZES)[number]) ? TSHIRT_SIZES : [form.tShirtSize, ...TSHIRT_SIZES];

  const toggle = (slot: string) =>
    setForm((f) => ({ ...f, availability: f.availability.includes(slot) ? f.availability.filter((s) => s !== slot) : [...f.availability, slot] }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFlash(null);
    const payload: ApiVolunteerSelfEdit = {
      tShirtSize: form.tShirtSize,
      emergencyContactName: form.emergencyContactName.trim(),
      emergencyContactPhone: form.emergencyContactPhone.trim(),
      availability: form.availability,
      languagesSpoken: form.languagesSpoken.trim(),
      dietaryRestrictions: form.dietaryRestrictions.trim(),
      medicalCertification: form.medicalCertification,
      ...(roleLocked ? {} : { rolePreference: form.rolePreference }),
    };
    const res = viewer === "staff" ? await staffUpdateVolunteerAction(volunteer.id, { ...payload, version: volunteer.updatedAt }) : await updateMyVolunteerDetailsAction(payload);
    setBusy(false);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not save." });
    setFlash({ tone: "success", text: viewer === "staff" ? "Saved. The volunteer has been told what changed." : "Saved. The volunteer desk can see the change." });
    router.refresh();
    onDone?.();
  };

  return (
    <form onSubmit={save} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field htmlFor={`${viewer}-tshirt`} label="T-shirt size">
          <Select id={`${viewer}-tshirt`} value={form.tShirtSize} onChange={(e) => setForm({ ...form, tShirtSize: e.target.value })}>
            {sizes.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </Field>
        <Field htmlFor={`${viewer}-role`} label="Preferred role" hint={roleLocked ? "Your role now comes from your shifts. Message the volunteer desk to change it." : undefined}>
          <Select id={`${viewer}-role`} value={form.rolePreference} disabled={roleLocked} onChange={(e) => setForm({ ...form, rolePreference: e.target.value })}>
            {[...new Set([form.rolePreference, ...VOLUNTEER_ROLES])].filter(Boolean).map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </Select>
        </Field>
        <Field htmlFor={`${viewer}-ec-name`} label="Emergency contact name" required>
          <TextInput id={`${viewer}-ec-name`} value={form.emergencyContactName} maxLength={128} required onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })} />
        </Field>
        <Field htmlFor={`${viewer}-ec-phone`} label="Emergency contact mobile" hint="10 digits" required>
          <TextInput
            id={`${viewer}-ec-phone`}
            type="tel"
            inputMode="numeric"
            pattern="\d{10}"
            required
            value={form.emergencyContactPhone}
            onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
          />
        </Field>
        <Field htmlFor={`${viewer}-lang`} label="Languages spoken">
          <TextInput id={`${viewer}-lang`} value={form.languagesSpoken} maxLength={128} onChange={(e) => setForm({ ...form, languagesSpoken: e.target.value })} />
        </Field>
        <Field htmlFor={`${viewer}-diet`} label="Dietary needs">
          <TextInput id={`${viewer}-diet`} value={form.dietaryRestrictions} maxLength={128} onChange={(e) => setForm({ ...form, dietaryRestrictions: e.target.value })} />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-charcoal-800">Availability</legend>
        <div className="flex flex-wrap gap-2">
          {[...new Set([...AVAILABILITY_SLOTS, ...form.availability])].map((slot) => (
            <ChoiceChip key={slot} selected={form.availability.includes(slot)} onClick={() => toggle(slot)}>
              {slot}
            </ChoiceChip>
          ))}
        </div>
      </fieldset>
      <Checkbox checked={form.medicalCertification} onChange={(e) => setForm({ ...form, medicalCertification: e.target.checked })}>
        Holds a first-aid / medical certification
      </Checkbox>
      {flash ? (
        <Notice tone={flash.tone} title={flash.tone === "success" ? "Saved" : "Not saved"}>
          {flash.text}
        </Notice>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" loading={busy} disabled={busy}>
          Save details
        </Button>
      </div>
    </form>
  );
}
