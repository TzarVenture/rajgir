"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LuPlus } from "react-icons/lu";
import { createVolunteerStationAction, deleteVolunteerStationAction, updateVolunteerStationAction } from "@/app/actions/volunteerOps";
import { Badge, Button, Checkbox, Field, Modal, Notice, Select, TextInput, Textarea } from "@/components/ui";
import type { ApiVolunteerStation, ApiVolunteerStationInput } from "@/lib/api";
import { VOLUNTEER_ROLES } from "./labels";

const EMPTY = { name: "", role: VOLUNTEER_ROLES[0] as string, sector: "", kmMark: "", latitude: "", longitude: "", capacity: "10", notes: "", isActive: true };

/**
 * Course and venue stations: name, role, sector, km mark, location (for the "away from station" check at check-in)
 * and how many volunteers it needs at one time, with how many places are taken per race.
 */
export function AdminStations({ stations }: { stations: ApiVolunteerStation[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<ApiVolunteerStation | "new" | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const open = (s: ApiVolunteerStation | "new") => {
    setEditing(s);
    setForm(
      s === "new"
        ? EMPTY
        : {
            name: s.name,
            role: s.role,
            sector: s.sector ?? "",
            kmMark: s.kmMark == null ? "" : String(s.kmMark),
            latitude: s.latitude == null ? "" : String(s.latitude),
            longitude: s.longitude == null ? "" : String(s.longitude),
            capacity: String(s.capacity),
            notes: s.notes ?? "",
            isActive: s.isActive,
          },
    );
  };

  const num = (v: string) => (v.trim() === "" ? null : Number(v));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const payload: ApiVolunteerStationInput = {
      name: form.name.trim(),
      role: form.role,
      sector: form.sector.trim(),
      kmMark: num(form.kmMark),
      latitude: num(form.latitude),
      longitude: num(form.longitude),
      capacity: Number(form.capacity),
      notes: form.notes.trim(),
      isActive: form.isActive,
    };
    setBusy("save");
    const res = editing === "new" || !editing ? await createVolunteerStationAction(payload) : await updateVolunteerStationAction(editing.id, { ...payload, version: editing.updatedAt });
    setBusy(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Not saved." });
    setFlash({ tone: "success", text: `${payload.name} saved.` });
    setEditing(null);
    router.refresh();
  }

  async function remove(s: ApiVolunteerStation) {
    setBusy(s.id);
    const res = await deleteVolunteerStationAction(s.id);
    setBusy(null);
    setFlash(res.success ? { tone: "success", text: `${s.name} deleted.` } : { tone: "error", text: res.error ?? "Not deleted." });
    if (res.success) router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button type="button" icon={LuPlus} onClick={() => open("new")}>
          Add station
        </Button>
      </div>
      {flash ? (
        <Notice tone={flash.tone} title={flash.tone === "success" ? "Done" : "Not done"}>
          {flash.text}
        </Notice>
      ) : null}
      {stations.length === 0 ? (
        <p className="rounded-xl border border-dashed border-charcoal-300 p-6 text-center text-sm text-charcoal-600">
          No stations yet. Add water points, marshal points, the baggage tent and the medal area, then give volunteers shifts at them.
        </p>
      ) : (
        <ul className="divide-y divide-charcoal-100 rounded-xl border border-charcoal-200 bg-white" aria-label="Stations">
          {stations.map((s) => {
            const full = s.assigned >= s.capacity;
            return (
              <li key={s.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-charcoal-900">{s.name}</span>
                    {!s.isActive ? <Badge tone="neutral">Switched off</Badge> : null}
                    <Badge tone={full ? "success" : s.assigned ? "warning" : "error"}>
                      {s.assigned} of {s.capacity} places taken
                    </Badge>
                    <Badge tone="info">{s.confirmed} confirmed</Badge>
                  </div>
                  <p className="text-xs text-charcoal-600">
                    {s.role}
                    {s.sector ? ` · sector ${s.sector}` : ""}
                    {s.kmMark != null ? ` · KM ${s.kmMark}` : ""}
                    {s.latitude != null && s.longitude != null ? " · location set" : " · no location (no distance check)"}
                  </p>
                  {s.byRace.length ? <p className="text-xs text-charcoal-500">{s.byRace.map((r) => `${r.race}: ${r.count}`).join(" · ")}</p> : null}
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button type="button" size="sm" variant="secondary" onClick={() => open(s)}>
                    Edit
                  </Button>
                  <Button type="button" size="sm" variant="secondary" loading={busy === s.id} disabled={Boolean(busy)} onClick={() => remove(s)}>
                    Delete
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === "new" ? "New station" : "Edit station"} size="lg">
        <form onSubmit={save} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field htmlFor="st-name" label="Name" required>
              <TextInput id="st-name" maxLength={64} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </Field>
            <Field htmlFor="st-role" label="Role it needs" required>
              <Select id="st-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {VOLUNTEER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </Field>
            <Field htmlFor="st-sector" label="Sector">
              <TextInput id="st-sector" maxLength={32} value={form.sector} onChange={(e) => setForm({ ...form, sector: e.target.value })} />
            </Field>
            <Field htmlFor="st-km" label="KM mark">
              <TextInput id="st-km" type="number" step="0.1" min="0" max="100" value={form.kmMark} onChange={(e) => setForm({ ...form, kmMark: e.target.value })} />
            </Field>
            <Field htmlFor="st-lat" label="Latitude" hint="For the distance check at check-in.">
              <TextInput id="st-lat" type="number" step="any" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} />
            </Field>
            <Field htmlFor="st-lng" label="Longitude">
              <TextInput id="st-lng" type="number" step="any" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} />
            </Field>
            <Field htmlFor="st-cap" label="Volunteers needed at one time" required>
              <TextInput id="st-cap" type="number" min="1" max="500" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} required />
            </Field>
          </div>
          <Field htmlFor="st-notes" label="Notes for volunteers">
            <Textarea id="st-notes" rows={2} maxLength={300} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
          <Checkbox checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })}>
            Station in use (switch off instead of deleting once it has shifts)
          </Checkbox>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy === "save"}>
              Save station
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
