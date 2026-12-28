"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { LuPlus, LuSearch, LuUserPlus } from "react-icons/lu";
import {
  bulkVolunteerShiftsAction,
  createVolunteerStationAction,
  deleteVolunteerStationAction,
  searchVolunteersForStationAction,
  updateVolunteerStationAction,
} from "@/app/actions/volunteerOps";
import { Badge, Button, Checkbox, Field, Modal, Notice, Select, TextInput, Textarea } from "@/components/ui";
import type { ApiAdminVolunteerRow, ApiVolunteerStation, ApiVolunteerStationInput } from "@/lib/api";
import { VOLUNTEER_ROLES } from "./labels";

type RaceOption = { id: string; distance: string; title: string };

const EMPTY = { name: "", role: VOLUNTEER_ROLES[0] as string, sector: "", kmMark: "", latitude: "", longitude: "", capacity: "10", notes: "", isActive: true };

/**
 * Course and venue stations with station-first staffing: create stations and assign approved volunteers
 * directly from a searchable multi-select dropdown inside each station.
 */
export function AdminStations({
  stations,
  volunteers = [],
  races = [],
}: {
  stations: ApiVolunteerStation[];
  volunteers?: ApiAdminVolunteerRow[];
  races?: RaceOption[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<ApiVolunteerStation | "new" | null>(null);
  const [assigning, setAssigning] = useState<ApiVolunteerStation | null>(null);
  const [volQuery, setVolQuery] = useState("");
  const [unassignedOnly, setUnassignedOnly] = useState(true);
  const [roleMatchOnly, setRoleMatchOnly] = useState(false);
  const [allowOver, setAllowOver] = useState(false);
  const [remoteVols, setRemoteVols] = useState<ApiAdminVolunteerRow[]>(volunteers);
  const [totalVols, setTotalVols] = useState(volunteers.length);
  const [loadingVols, setLoadingVols] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [shiftDate, setShiftDate] = useState("2027-02-28");
  const [startTime, setStartTime] = useState("05:00");
  const [endTime, setEndTime] = useState("11:00");
  const [raceCategoryId, setRaceCategoryId] = useState("");
  const [assignProgress, setAssignProgress] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const fetchVolunteers = useCallback(async (q: string, unassigned: boolean, offset = 0, append = false) => {
    setLoadingVols(true);
    const res = await searchVolunteersForStationAction({ q, unassignedOnly: unassigned, offset, limit: 50 });
    setLoadingVols(false);
    if (!res.success || !res.data) return;
    setTotalVols(res.data.total);
    setRemoteVols((prev) => {
      if (!append) return res.data!.volunteers;
      const seen = new Set(prev.map((p) => p.id));
      return [...prev, ...res.data!.volunteers.filter((v) => !seen.has(v.id))];
    });
  }, []);

  useEffect(() => {
    if (!assigning) return;
    const t = setTimeout(() => {
      void fetchVolunteers(volQuery, unassignedOnly, 0, false);
    }, 250);
    return () => clearTimeout(t);
  }, [assigning, volQuery, unassignedOnly, fetchVolunteers]);

  const filteredVolunteers = useMemo(() => {
    if (!roleMatchOnly || !assigning) return remoteVols;
    const target = assigning.role.toLowerCase();
    return remoteVols.filter((v) => (v.rolePreference ?? "").toLowerCase().includes(target));
  }, [remoteVols, roleMatchOnly, assigning]);

  const toggleVolunteer = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const selectAllShown = () => {
    const ids = filteredVolunteers.map((v) => v.id);
    setSelectedIds((prev) => Array.from(new Set([...prev, ...ids])));
  };

  const selectRemaining = () => {
    if (!assigning) return;
    const remaining = Math.max(0, assigning.capacity - assigning.assigned);
    if (remaining === 0) return;
    const pick = filteredVolunteers.filter((v) => !selectedIds.includes(v.id)).slice(0, remaining).map((v) => v.id);
    setSelectedIds((prev) => [...prev, ...pick]);
  };

  const openAssign = (s: ApiVolunteerStation) => {
    setVolQuery("");
    setUnassignedOnly(true);
    setRoleMatchOnly(false);
    setAllowOver(false);
    setSelectedIds([]);
    setRaceCategoryId("");
    setAssignProgress(null);
    setAssigning(s);
  };

  const assignSelected = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigning || selectedIds.length === 0) return;
    const startsAt = `${shiftDate}T${startTime}:00+05:30`;
    const endsAt = `${shiftDate}T${endTime}:00+05:30`;
    setBusy("assign");
    let placed = 0;
    let failed = 0;
    const CHUNK = 50;
    for (let i = 0; i < selectedIds.length; i += CHUNK) {
      const batch = selectedIds.slice(i, i + CHUNK);
      setAssignProgress(`Assigning ${Math.min(i + batch.length, selectedIds.length)} of ${selectedIds.length}…`);
      const res = await bulkVolunteerShiftsAction(batch, {
        stationId: assigning.id,
        raceCategoryId: raceCategoryId || null,
        role: assigning.role,
        startsAt,
        endsAt,
        allowOverCapacity: allowOver,
      });
      if (res.success && res.data) {
        placed += res.data.placed;
        failed += res.data.failed;
      } else {
        failed += batch.length;
      }
    }
    setBusy(null);
    setAssignProgress(null);
    setFlash({
      tone: failed > 0 ? "error" : "success",
      text: `Assigned ${placed} volunteer${placed === 1 ? "" : "s"} to ${assigning.name}${failed ? ` (${failed} could not be assigned — check conflicts or capacity)` : ""}.`,
    });
    setAssigning(null);
    router.refresh();
  };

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
                <div className="flex shrink-0 flex-wrap gap-2">
                  {s.isActive ? (
                    <Button type="button" size="sm" icon={LuUserPlus} onClick={() => openAssign(s)}>
                      Assign volunteers
                    </Button>
                  ) : null}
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

      <Modal open={Boolean(assigning)} onClose={() => (busy === "assign" ? undefined : setAssigning(null))} title={assigning ? `Assign volunteers to ${assigning.name}` : "Assign volunteers"} size="lg">
        {assigning ? (
          <form onSubmit={assignSelected} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <Field htmlFor="as-date" label="Date" required>
                <TextInput id="as-date" type="date" value={shiftDate} onChange={(e) => setShiftDate(e.target.value)} required />
              </Field>
              <Field htmlFor="as-start" label="Start" required>
                <TextInput id="as-start" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
              </Field>
              <Field htmlFor="as-end" label="End" required>
                <TextInput id="as-end" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
              </Field>
              <Field htmlFor="as-race" label="Race (optional)">
                <Select id="as-race" value={raceCategoryId} onChange={(e) => setRaceCategoryId(e.target.value)}>
                  <option value="">All races</option>
                  {races.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.distance} · {r.title}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            {/* Live capacity meter */}
            {(() => {
              const projected = assigning.assigned + selectedIds.length;
              const pct = Math.min(100, Math.round((projected / Math.max(1, assigning.capacity)) * 100));
              const over = projected > assigning.capacity;
              return (
                <div className="space-y-1.5 rounded-lg border border-charcoal-200 bg-surface-soft px-3 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-charcoal-800">
                      Capacity: {assigning.assigned} / {assigning.capacity}
                      {selectedIds.length > 0 ? (
                        <span className={over ? "ml-1 text-brand-red-dark" : "ml-1 text-emerald-700"}>
                          → {projected} / {assigning.capacity} ({over ? `${projected - assigning.capacity} over` : `${assigning.capacity - projected} left`})
                        </span>
                      ) : null}
                    </span>
                    <span className="text-charcoal-500">Showing {filteredVolunteers.length} of {totalVols} approved</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-charcoal-200">
                    <div className={`h-full rounded-full transition-[width] ${over ? "bg-brand-red" : "bg-emerald-600"}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })()}

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <Checkbox checked={unassignedOnly} onChange={(e) => setUnassignedOnly(e.target.checked)}>
                    Unassigned only
                  </Checkbox>
                  <Checkbox checked={roleMatchOnly} onChange={(e) => setRoleMatchOnly(e.target.checked)}>
                    Matches role ({assigning.role})
                  </Checkbox>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {assigning.capacity > assigning.assigned ? (
                    <button type="button" onClick={selectRemaining} className="font-semibold text-emerald-700 hover:underline">
                      Select remaining ({assigning.capacity - assigning.assigned})
                    </button>
                  ) : null}
                  {filteredVolunteers.length > 0 ? (
                    <button type="button" onClick={selectAllShown} className="font-semibold text-charcoal-700 hover:underline">
                      Select all shown
                    </button>
                  ) : null}
                  {selectedIds.length > 0 ? (
                    <button type="button" onClick={() => setSelectedIds([])} className="font-semibold text-brand-red hover:underline">
                      Clear ({selectedIds.length})
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="relative">
                <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400" aria-hidden />
                <TextInput className="pl-9" placeholder="Search all volunteers by name, email or phone…" value={volQuery} onChange={(e) => setVolQuery(e.target.value)} />
              </div>

              {loadingVols && filteredVolunteers.length === 0 ? (
                <p className="rounded-lg border border-charcoal-200 p-4 text-center text-sm text-charcoal-500">Searching volunteers…</p>
              ) : filteredVolunteers.length === 0 ? (
                <p className="rounded-lg border border-dashed border-charcoal-200 p-4 text-center text-sm text-charcoal-500">
                  {unassignedOnly ? "No unassigned volunteers match. Turn off 'Unassigned only' to include already-assigned volunteers." : "No approved volunteers match your search."}
                </p>
              ) : (
                <ul className="max-h-60 divide-y divide-charcoal-100 overflow-y-auto rounded-lg border border-charcoal-200 bg-white">
                  {filteredVolunteers.map((v) => {
                    const checked = selectedIds.includes(v.id);
                    return (
                      <li key={v.id} className={`flex items-center gap-3 px-3 py-2 text-sm hover:bg-surface-soft ${checked ? "bg-brand-red-light/30" : ""}`}>
                        <input
                          type="checkbox"
                          id={`pick-vol-${v.id}`}
                          checked={checked}
                          onChange={() => toggleVolunteer(v.id)}
                          className="h-4 w-4 rounded border-charcoal-300 text-brand-red focus:ring-brand-red"
                        />
                        <label htmlFor={`pick-vol-${v.id}`} className="min-w-0 flex-1 cursor-pointer">
                          <span className="font-semibold text-charcoal-900">{v.fullName}</span>
                          <span className="ml-2 text-xs text-charcoal-500">
                            {v.rolePreference} · {v.email}
                          </span>
                        </label>
                        <Badge tone={v.upcomingShifts === 0 ? "success" : "warning"}>
                          {v.upcomingShifts === 0
                            ? "Unassigned"
                            : (stations.find((st) => st.id === v.nextShift?.stationId)?.name ?? `${v.upcomingShifts} shift${v.upcomingShifts === 1 ? "" : "s"}`)}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              )}

              {remoteVols.length < totalVols ? (
                <div className="flex justify-center">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={loadingVols}
                    onClick={() => void fetchVolunteers(volQuery, unassignedOnly, remoteVols.length, true)}
                  >
                    Load more ({totalVols - remoteVols.length} remaining)
                  </Button>
                </div>
              ) : null}

              {assigning.assigned + selectedIds.length > assigning.capacity ? (
                <Checkbox checked={allowOver} onChange={(e) => setAllowOver(e.target.checked)}>
                  Allow assigning over station capacity ({assigning.capacity})
                </Checkbox>
              ) : null}
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-charcoal-500">{assignProgress ?? (selectedIds.length > 50 ? "Will be assigned in batches of 50." : "")}</span>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={() => setAssigning(null)} disabled={busy === "assign"}>
                  Cancel
                </Button>
                <Button type="submit" loading={busy === "assign"} disabled={selectedIds.length === 0}>
                  Assign {selectedIds.length || ""} volunteer{selectedIds.length === 1 ? "" : "s"}
                </Button>
              </div>
            </div>
          </form>
        ) : null}
      </Modal>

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
