"use client";

import { useState } from "react";
import { Button, Checkbox, Field, Notice, Select, TextInput, Textarea } from "@/components/ui";
import type { ApiRaceOption, ApiVolunteerShift, ApiVolunteerShiftInput } from "@/lib/api";
import { VOLUNTEER_ROLES, fromLocalInput, toLocalInput } from "./labels";

export type StationOption = { id: string; name: string; role: string; sector: string | null; capacity: number };

/**
 * Staff form for a shift: station, race (or all races), role, start and end in India time, supervisor and
 * instructions. Used for one volunteer, for several at once, and to edit a shift. A full station is refused unless
 * "place anyway" is ticked; the API checks overlaps and capacity again.
 */
export function ShiftForm({
  stations,
  races,
  shift,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  stations: StationOption[];
  races: ApiRaceOption[];
  shift?: ApiVolunteerShift;
  submitLabel: string;
  onSubmit: (payload: ApiVolunteerShiftInput & { version?: string }) => Promise<{ success: boolean; error?: string }>;
  onCancel?: () => void;
}) {
  const [form, setForm] = useState({
    stationId: shift?.stationId ?? stations[0]?.id ?? "",
    raceCategoryId: shift?.raceCategoryId ?? "",
    role: shift?.role ?? "",
    startsAt: toLocalInput(shift?.startsAt),
    endsAt: toLocalInput(shift?.endsAt),
    supervisorName: shift?.supervisorName ?? "",
    supervisorPhone: shift?.supervisorPhone ?? "",
    instructions: shift?.instructions ?? "",
    allowOverCapacity: false,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const station = stations.find((s) => s.id === form.stationId);
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  if (!stations.length) {
    return (
      <Notice tone="warning" title="No stations yet">
        Add stations on the Stations page first; every shift belongs to a station.
      </Notice>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.startsAt || !form.endsAt) return setError("Choose when the shift starts and ends.");
    setBusy(true);
    setError(null);
    const res = await onSubmit({
      stationId: form.stationId,
      raceCategoryId: form.raceCategoryId || null,
      role: form.role || undefined,
      startsAt: fromLocalInput(form.startsAt),
      endsAt: fromLocalInput(form.endsAt),
      supervisorName: form.supervisorName.trim(),
      supervisorPhone: form.supervisorPhone.trim(),
      instructions: form.instructions.trim(),
      allowOverCapacity: form.allowOverCapacity || undefined,
      version: shift?.updatedAt,
    });
    setBusy(false);
    if (!res.success) setError(res.error ?? "Could not save the shift.");
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field htmlFor="shift-station" label="Station" required>
          <Select id="shift-station" value={form.stationId} onChange={(e) => set("stationId", e.target.value)}>
            {stations.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.sector ? ` (sector ${s.sector})` : ""} - {s.capacity} places
              </option>
            ))}
          </Select>
        </Field>
        <Field htmlFor="shift-race" label="Race" hint="Leave on All races for venue, expo and baggage duty.">
          <Select id="shift-race" value={form.raceCategoryId} onChange={(e) => set("raceCategoryId", e.target.value)}>
            <option value="">All races</option>
            {races.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title} ({r.distance}, starts {r.startTime})
              </option>
            ))}
          </Select>
        </Field>
        <Field htmlFor="shift-role" label="Role" hint={station ? `Leave empty to use the station's role (${station.role}).` : undefined}>
          <Select id="shift-role" value={form.role} onChange={(e) => set("role", e.target.value)}>
            <option value="">Station role{station ? ` (${station.role})` : ""}</option>
            {VOLUNTEER_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </Select>
        </Field>
        <div className="hidden sm:block" />
        <Field htmlFor="shift-start" label="Starts (India time)" required>
          <TextInput id="shift-start" type="datetime-local" value={form.startsAt} onChange={(e) => set("startsAt", e.target.value)} required />
        </Field>
        <Field htmlFor="shift-end" label="Ends (India time)" required>
          <TextInput id="shift-end" type="datetime-local" value={form.endsAt} onChange={(e) => set("endsAt", e.target.value)} required />
        </Field>
        <Field htmlFor="shift-sup" label="Supervisor name">
          <TextInput id="shift-sup" value={form.supervisorName} onChange={(e) => set("supervisorName", e.target.value)} maxLength={128} />
        </Field>
        <Field htmlFor="shift-sup-phone" label="Supervisor mobile" hint="10 digits">
          <TextInput
            id="shift-sup-phone"
            type="tel"
            inputMode="numeric"
            pattern="\d{10}"
            value={form.supervisorPhone}
            onChange={(e) => set("supervisorPhone", e.target.value.replace(/\D/g, "").slice(0, 10))}
          />
        </Field>
      </div>
      <Field htmlFor="shift-instructions" label="Instructions for the volunteer" hint="Where to report, what to bring.">
        <Textarea id="shift-instructions" rows={2} maxLength={500} value={form.instructions} onChange={(e) => set("instructions", e.target.value)} />
      </Field>
      <Checkbox checked={form.allowOverCapacity} onChange={(e) => set("allowOverCapacity", e.target.checked)}>
        Place anyway if the station is already full at that time
      </Checkbox>
      {error ? (
        <Notice tone="error" title="Shift not saved">
          {error}
        </Notice>
      ) : null}
      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" loading={busy} disabled={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
