"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LuArrowRightLeft, LuLogIn, LuLogOut, LuMegaphone, LuPhone } from "react-icons/lu";
import { announceToVolunteersAction, noShowVolunteerShiftAction, staffVolunteerCheckInAction, staffVolunteerCheckOutAction, updateVolunteerShiftAction } from "@/app/actions/volunteerOps";
import { Badge, Button, Field, Modal, Notice, Select, StatCard, TextInput, Textarea } from "@/components/ui";
import type { ApiVolunteerRoster } from "@/lib/api";
import { AutoRefresh } from "./AutoRefresh";
import { ROSTER_STATE, VOLUNTEER_ROLES, hours, raceOf, shiftWhen } from "./labels";

/**
 * Race-day roster: every shift on the chosen day with who has arrived, is on a break, is late or did not show.
 * Staff check people in or out, mark no-shows and message a group, and the page refreshes itself.
 */
export function AdminRoster({ data, now }: { data: ApiVolunteerRoster; now: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [announce, setAnnounce] = useState(false);
  const [msg, setMsg] = useState({ title: "", body: "", stationId: params.get("stationId") ?? "", raceCategoryId: params.get("raceCategoryId") ?? "", role: "" });
  const [stateFilter, setStateFilter] = useState("");
  const [moving, setMoving] = useState<ApiVolunteerRoster["rows"][number] | null>(null);
  const [moveStationId, setMoveStationId] = useState("");

  const submitMove = async () => {
    if (!moving || !moveStationId) return;
    setBusy(`move-${moving.shift.id}`);
    const res = await updateVolunteerShiftAction(moving.shift.id, {
      stationId: moveStationId,
      version: moving.shift.updatedAt,
    });
    setBusy(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not move volunteer." });
    const targetName = data.options.stations.find((st) => st.id === moveStationId)?.name ?? "new station";
    setFlash({ tone: "success", text: `Moved ${moving.volunteer.fullName} to ${targetName}.` });
    setMoving(null);
    router.refresh();
  };

  const go = (k: string, v: string) => {
    const next = new URLSearchParams(params.toString());
    if (v) next.set(k, v);
    else next.delete(k);
    router.push(`${pathname}${next.size ? `?${next}` : ""}`);
  };

  async function act(key: string, fn: () => Promise<{ success: boolean; error?: string }>, ok: string) {
    setBusy(key);
    const res = await fn();
    setBusy(null);
    setFlash(res.success ? { tone: "success", text: ok } : { tone: "error", text: res.error ?? "Something went wrong." });
    if (res.success) router.refresh();
  }

  const rows = stateFilter ? data.rows.filter((r) => r.state === stateFilter) : data.rows;
  const s = data.summary;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Field htmlFor="roster-day" label="Day">
          <TextInput id="roster-day" type="date" value={data.day} onChange={(e) => go("day", e.target.value)} />
        </Field>
        <Field htmlFor="roster-station" label="Station">
          <Select id="roster-station" value={params.get("stationId") ?? ""} onChange={(e) => go("stationId", e.target.value)}>
            <option value="">All stations</option>
            {data.options.stations.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field htmlFor="roster-race" label="Race">
          <Select id="roster-race" value={params.get("raceCategoryId") ?? ""} onChange={(e) => go("raceCategoryId", e.target.value)}>
            <option value="">All races</option>
            {data.options.races.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="button" icon={LuMegaphone} onClick={() => setAnnounce(true)}>
          Message a group
        </Button>
        <AutoRefresh seconds={30} paused={announce || Boolean(busy)} />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <StatCard label="Expected" value={s.expected} />
        <StatCard label="On duty" value={s.onDuty} />
        <StatCard label="On break" value={s.onBreak} />
        <StatCard label="Late" value={s.late} />
        <StatCard label="No-show" value={s.noShow} />
        <StatCard label="Not confirmed" value={s.unconfirmed} />
        <StatCard label="Checked out" value={s.done} />
      </div>

      <div className="flex flex-wrap gap-2">
        {["", "LATE", "UNCONFIRMED", "ON_DUTY", "ON_BREAK", "NO_SHOW", "DONE", "NOT_STARTED"].map((k) => (
          <button
            key={k || "all"}
            type="button"
            aria-pressed={stateFilter === k}
            onClick={() => setStateFilter(k)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${stateFilter === k ? "border-brand-red bg-brand-red text-white" : "border-charcoal-200 bg-white text-charcoal-700"}`}
          >
            {k ? ROSTER_STATE[k as keyof typeof ROSTER_STATE].label : "Everyone"}
          </button>
        ))}
      </div>

      {flash ? (
        <Notice tone={flash.tone} title={flash.tone === "success" ? "Done" : "Not done"}>
          {flash.text}
        </Notice>
      ) : null}

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-charcoal-300 p-6 text-center text-sm text-charcoal-600">No shifts on this day{stateFilter ? " in this state" : ""}.</p>
      ) : (
        <ul className="divide-y divide-charcoal-100 rounded-xl border border-charcoal-200 bg-white" aria-label="Roster">
          {rows.map(({ shift, volunteer, attendance, state }) => (
            <li key={shift.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={ROSTER_STATE[state].tone}>{ROSTER_STATE[state].label}</Badge>
                  <Link href={`/admin/volunteers/${volunteer.id}`} className="font-semibold text-charcoal-900 hover:text-brand-red">
                    {volunteer.fullName}
                  </Link>
                  {volunteer.phone ? (
                    <a href={`tel:${volunteer.phone}`} className="inline-flex items-center gap-1 text-xs text-brand-red">
                      <LuPhone aria-hidden /> {volunteer.phone}
                    </a>
                  ) : null}
                </div>
                <p className="text-xs text-charcoal-600">
                  {shift.station.name} · {raceOf(shift)} · {shift.role} · {shiftWhen(shift)}
                </p>
                {attendance ? (
                  <p className="text-xs text-charcoal-500">
                    In {new Date(attendance.checkInAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" })}
                    {attendance.checkOutAt ? `, out after ${hours(attendance.checkInAt, attendance.checkOutAt)} h` : ""}
                    {attendance.distanceM != null && attendance.distanceM > 1000 ? ` · ${(attendance.distanceM / 1000).toFixed(1)} km from the station` : ""}
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {state === "ON_DUTY" || state === "ON_BREAK" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={LuLogOut}
                    loading={busy === `out-${shift.id}`}
                    disabled={Boolean(busy)}
                    onClick={() => attendance && act(`out-${shift.id}`, () => staffVolunteerCheckOutAction(attendance.id), `${volunteer.fullName} checked out.`)}
                  >
                    Check out
                  </Button>
                ) : null}
                {["LATE", "UNCONFIRMED", "NOT_STARTED", "NO_SHOW"].includes(state) ? (
                  <Button
                    type="button"
                    size="sm"
                    icon={LuLogIn}
                    loading={busy === `in-${shift.id}`}
                    disabled={Boolean(busy)}
                    onClick={() => act(`in-${shift.id}`, () => staffVolunteerCheckInAction(volunteer.id, shift.id), `${volunteer.fullName} checked in.`)}
                  >
                    Check in
                  </Button>
                ) : null}
                {state === "LATE" || (state === "UNCONFIRMED" && new Date(shift.startsAt).getTime() <= now) ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={busy === `ns-${shift.id}`}
                    disabled={Boolean(busy)}
                    onClick={() => act(`ns-${shift.id}`, () => noShowVolunteerShiftAction(shift.id, shift.updatedAt), `${volunteer.fullName} marked as not arrived.`)}
                  >
                    No-show
                  </Button>
                ) : null}
                {["LATE", "UNCONFIRMED", "NOT_STARTED"].includes(state) && data.options.stations.length > 1 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={LuArrowRightLeft}
                    disabled={Boolean(busy)}
                    onClick={() => {
                      const other = data.options.stations.find((st) => st.id !== shift.stationId);
                      setMoveStationId(other?.id ?? shift.stationId);
                      setMoving({ shift, volunteer, attendance, state });
                    }}
                  >
                    Move
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal open={announce} onClose={() => setAnnounce(false)} title="Message a group of volunteers" size="lg">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy("announce");
            const res = await announceToVolunteersAction(msg);
            setBusy(null);
            if (!res.success || !res.data) return setFlash({ tone: "error", text: res.error ?? "Not sent." });
            setFlash({ tone: "success", text: `Sent to ${res.data.sent} volunteer(s): ${res.data.audience}.` });
            setAnnounce(false);
            setMsg({ ...msg, title: "", body: "" });
          }}
        >
          <p className="text-sm text-charcoal-600">
            Goes to approved volunteers with an upcoming shift matching the filters (or every approved volunteer if none are set), as a notification and a line
            in their message thread.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field htmlFor="ann-station" label="Station">
              <Select id="ann-station" value={msg.stationId} onChange={(e) => setMsg({ ...msg, stationId: e.target.value })}>
                <option value="">Any</option>
                {data.options.stations.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field htmlFor="ann-race" label="Race">
              <Select id="ann-race" value={msg.raceCategoryId} onChange={(e) => setMsg({ ...msg, raceCategoryId: e.target.value })}>
                <option value="">Any</option>
                {data.options.races.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Field htmlFor="ann-role" label="Role">
              <Select id="ann-role" value={msg.role} onChange={(e) => setMsg({ ...msg, role: e.target.value })}>
                <option value="">Any</option>
                {VOLUNTEER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field htmlFor="ann-title" label="Title" required>
            <TextInput id="ann-title" maxLength={120} value={msg.title} onChange={(e) => setMsg({ ...msg, title: e.target.value })} required />
          </Field>
          <Field htmlFor="ann-body" label="Message" required>
            <Textarea id="ann-body" rows={4} maxLength={2000} value={msg.body} onChange={(e) => setMsg({ ...msg, body: e.target.value })} required />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAnnounce(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy === "announce"} disabled={msg.title.trim().length < 3 || msg.body.trim().length < 3}>
              Send
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={Boolean(moving)}
        onClose={() => !busy && setMoving(null)}
        title={moving ? `Move ${moving.volunteer.fullName} to another station` : "Move volunteer"}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={Boolean(busy)} onClick={() => setMoving(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              icon={LuArrowRightLeft}
              loading={Boolean(moving && busy === `move-${moving.shift.id}`)}
              disabled={!moveStationId || (moving ? moveStationId === moving.shift.stationId : true) || Boolean(busy)}
              onClick={submitMove}
            >
              Move volunteer
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {moving ? (
            <p className="text-sm text-charcoal-700">
              Currently at <strong>{moving.shift.station.name}</strong> ({shiftWhen(moving.shift)}). Pick the new station below.
            </p>
          ) : null}
          <Field htmlFor="move-station" label="New station" required>
            <Select id="move-station" value={moveStationId} onChange={(e) => setMoveStationId(e.target.value)}>
              {data.options.stations.map((st) => (
                <option key={st.id} value={st.id} disabled={moving ? st.id === moving.shift.stationId : false}>
                  {st.name}
                  {moving && st.id === moving.shift.stationId ? " (current)" : ""}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Modal>
    </div>
  );
}
