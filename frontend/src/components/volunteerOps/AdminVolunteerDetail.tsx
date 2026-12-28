"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuArrowLeft, LuCheck, LuLogIn, LuLogOut, LuPencil, LuPlus, LuUserX } from "react-icons/lu";
import {
  cancelVolunteerShiftAction,
  correctVolunteerAttendanceAction,
  createVolunteerShiftAction,
  deleteVolunteerShiftAction,
  noShowVolunteerShiftAction,
  staffVolunteerCheckInAction,
  staffVolunteerCheckOutAction,
  staffVolunteerDecisionAction,
  updateVolunteerShiftAction,
} from "@/app/actions/volunteerOps";
import { SectionCard } from "@/components/dashboard/DashboardParts";
import { Badge, Button, Field, Modal, Notice, StatCard, TextInput, Textarea } from "@/components/ui";
import type { ApiAdminVolunteerDetail, ApiAttendance, ApiVolunteerShift } from "@/lib/api";
import { SHIFT_STATUS, VOLUNTEER_STATUS, fromLocalInput, hours, raceOf, shiftWhen, toLocalInput, when } from "./labels";
import { ShiftForm } from "./ShiftForm";
import { VolunteerDetailsForm } from "./VolunteerDetailsForm";
import { VolunteerThread } from "./VolunteerThread";

type Flash = { tone: "success" | "error"; text: string } | null;
type Dialog =
  | { kind: "reject" }
  | { kind: "edit" }
  | { kind: "addShift" }
  | { kind: "editShift"; shift: ApiVolunteerShift }
  | { kind: "cancelShift"; shift: ApiVolunteerShift }
  | { kind: "correct"; record: ApiAttendance }
  | null;

/**
 * One volunteer for staff, who own every record: the decision (approve, reject, remove, reinstate), their details,
 * shifts per race (add, move, cancel, no-show), attendance (check in / out on their behalf, correct times), the
 * message thread with staff-only notes, and the incidents they reported.
 */
export function AdminVolunteerDetail({ data, now }: { data: ApiAdminVolunteerDetail; now: number }) {
  const router = useRouter();
  const v = data.volunteer;
  const status = v.status ?? "pending";
  const [flash, setFlash] = useState<Flash>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [note, setNote] = useState("");
  const [times, setTimes] = useState({ checkInAt: "", checkOutAt: "", note: "" });

  const openRecord = v.attendance.find((a) => !a.checkOutAt) ?? null;
  const live = (s: ApiVolunteerShift) => s.status === "ASSIGNED" || s.status === "CONFIRMED";
  const attended = new Set(v.attendance.map((a) => a.shiftId).filter(Boolean));
  const upcoming = v.shifts.filter((s) => live(s) && new Date(s.endsAt).getTime() > now);
  const checklistDone = Object.keys(v.checklist ?? {}).length;

  async function act(key: string, fn: () => Promise<{ success: boolean; error?: string }>, ok: string, close = true) {
    setBusy(key);
    setFlash(null);
    const res = await fn();
    setBusy(null);
    if (!res.success) {
      setFlash({ tone: "error", text: res.error ?? "Something went wrong." });
      return res;
    }
    setFlash({ tone: "success", text: ok });
    if (close) setDialog(null);
    setNote("");
    router.refresh();
    return res;
  }

  return (
    <div className="space-y-6">
      <Link href="/admin/volunteers" className="inline-flex items-center gap-1 text-sm font-semibold text-charcoal-600 hover:text-brand-red">
        <LuArrowLeft aria-hidden /> All volunteers
      </Link>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">{v.fullName}</h1>
          <p className="text-sm text-charcoal-600">
            {v.email} · {v.phone || "no phone"} · applied {when(v.submittedAt)} for {v.rolePreference}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge tone={VOLUNTEER_STATUS[status]?.tone ?? "neutral"}>{VOLUNTEER_STATUS[status]?.label ?? status}</Badge>
            {v.accountStatus === "SUSPENDED" ? <Badge tone="error">Account suspended</Badge> : null}
            <Badge tone={v.dutyStatus === "OFF_DUTY" ? "neutral" : "success"}>{v.dutyStatus.replace("_", " ").toLowerCase()}</Badge>
            {(v.reappealCount ?? 0) > 0 ? <Badge tone="info">Re-appealed {v.reappealCount}x</Badge> : null}
            {data.unreadBeforeOpen ? <Badge tone="brand">{data.unreadBeforeOpen} new message(s)</Badge> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {status !== "approved" ? (
            <Button
              type="button"
              icon={LuCheck}
              loading={busy === "approve"}
              disabled={Boolean(busy)}
              onClick={() => act("approve", () => staffVolunteerDecisionAction(v.id, "approve", undefined, v.updatedAt), `${v.fullName} approved and told.`)}
            >
              {status === "pending" ? "Approve" : "Reinstate"}
            </Button>
          ) : null}
          {status === "pending" || status === "approved" ? (
            <Button type="button" variant="secondary" icon={LuUserX} disabled={Boolean(busy)} onClick={() => setDialog({ kind: "reject" })}>
              {status === "approved" ? "Remove from team" : "Reject"}
            </Button>
          ) : null}
          <Button type="button" variant="secondary" icon={LuPencil} onClick={() => setDialog({ kind: "edit" })}>
            Edit details
          </Button>
        </div>
      </div>

      {flash ? (
        <Notice tone={flash.tone} title={flash.tone === "success" ? "Done" : "Not done"}>
          {flash.text}
        </Notice>
      ) : null}

      {status === "pending" && v.reappealReason ? (
        <Notice tone="info" title="Re-appeal">
          {v.reappealReason}
        </Notice>
      ) : null}
      {status === "rejected" && v.rejectionNote ? (
        <Notice tone="error" title="Rejected for">
          {v.rejectionNote}
        </Notice>
      ) : null}
      {status === "withdrawn" ? (
        <Notice tone="warning" title={`Withdrew ${when(v.withdrawnAt)}`}>
          {v.withdrawReason ?? "No reason given."}
        </Notice>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Upcoming shifts" value={upcoming.length} />
        <StatCard label="Waiting for answer" value={upcoming.filter((s) => s.status === "ASSIGNED").length} />
        <StatCard label="Hours served" value={data.hoursServed} />
        <StatCard label="Checklist ticked" value={checklistDone} />
      </div>

      <SectionCard
        title="Shifts"
        description="Each shift is a station, a race (or all races) and a time. The volunteer confirms or declines; moving a shift asks them again."
        tag={
          status === "approved" ? (
            <Button type="button" size="sm" icon={LuPlus} onClick={() => setDialog({ kind: "addShift" })}>
              Add shift
            </Button>
          ) : (
            <Badge tone="neutral">Approve first</Badge>
          )
        }
      >
        {v.shifts.length === 0 ? (
          <p className="text-sm text-charcoal-600">No shifts yet.</p>
        ) : (
          <ul className="divide-y divide-charcoal-100" aria-label="Shifts">
            {[...v.shifts].reverse().map((s) => {
              const started = new Date(s.startsAt).getTime() <= now;
              const isLive = live(s);
              return (
                <li key={s.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={SHIFT_STATUS[s.status].tone}>{SHIFT_STATUS[s.status].label}</Badge>
                      <Badge tone="brand">{raceOf(s)}</Badge>
                      <span className="font-semibold text-charcoal-900">{shiftWhen(s)}</span>
                    </div>
                    <p className="mt-1 text-charcoal-700">
                      {s.station.name}
                      {s.station.sector ? `, sector ${s.station.sector}` : ""} · {s.role}
                      {s.supervisorName ? ` · Supervisor ${s.supervisorName}${s.supervisorPhone ? ` (${s.supervisorPhone})` : ""}` : ""}
                    </p>
                    {s.statusReason ? <p className="text-xs text-charcoal-500">Reason: {s.statusReason}</p> : null}
                    {s.instructions ? <p className="text-xs text-charcoal-500">Instructions: {s.instructions}</p> : null}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {(isLive || s.status === "DECLINED") && status === "approved" ? (
                      <Button type="button" size="sm" variant="secondary" onClick={() => setDialog({ kind: "editShift", shift: s })}>
                        {s.status === "DECLINED" ? "Offer again" : "Edit"}
                      </Button>
                    ) : null}
                    {(isLive || s.status === "NO_SHOW") && status === "approved" && !openRecord && !attended.has(s.id) ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={LuLogIn}
                        loading={busy === `in-${s.id}`}
                        disabled={Boolean(busy)}
                        onClick={() => act(`in-${s.id}`, () => staffVolunteerCheckInAction(v.id, s.id), `${v.fullName} checked in.`)}
                      >
                        Check in
                      </Button>
                    ) : null}
                    {isLive && started && !attended.has(s.id) ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        loading={busy === `ns-${s.id}`}
                        disabled={Boolean(busy)}
                        onClick={() => act(`ns-${s.id}`, () => noShowVolunteerShiftAction(s.id, s.updatedAt), "Marked as not arrived. The volunteer can reply in the thread.")}
                      >
                        No-show
                      </Button>
                    ) : null}
                    {isLive || s.status === "DECLINED" ? (
                      <Button type="button" size="sm" variant="secondary" onClick={() => setDialog({ kind: "cancelShift", shift: s })}>
                        Cancel
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      <SectionCard
        title="Attendance"
        description="Check-ins by the volunteer or the desk. Correct a forgotten check-out here; the volunteer is told."
        tag={
          openRecord ? (
            <Button
              type="button"
              size="sm"
              icon={LuLogOut}
              loading={busy === "out"}
              disabled={Boolean(busy)}
              onClick={() => act("out", () => staffVolunteerCheckOutAction(openRecord.id), `${v.fullName} checked out.`)}
            >
              Check out now
            </Button>
          ) : status === "approved" ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={LuLogIn}
              loading={busy === "in"}
              disabled={Boolean(busy)}
              onClick={() => act("in", () => staffVolunteerCheckInAction(v.id), `${v.fullName} checked in.`)}
            >
              Check in now
            </Button>
          ) : null
        }
      >
        {v.attendance.length === 0 ? (
          <p className="text-sm text-charcoal-600">No check-ins yet.</p>
        ) : (
          <ul className="divide-y divide-charcoal-100" aria-label="Attendance">
            {v.attendance.map((a) => (
              <li key={a.id} className="flex flex-col gap-2 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-semibold text-charcoal-900">
                    {when(a.checkInAt)} → {a.checkOutAt ? when(a.checkOutAt) : <Badge tone="success">on site</Badge>} · {hours(a.checkInAt, a.checkOutAt)} h
                  </p>
                  <p className="text-xs text-charcoal-500">
                    {a.station ?? "No station"}
                    {a.distanceM != null ? ` · ${a.distanceM >= 1000 ? `${(a.distanceM / 1000).toFixed(1)} km` : `${a.distanceM} m`} from the station` : ""}
                    {a.recordedBy ? ` · recorded by ${a.recordedBy}` : ""}
                    {a.note ? ` · ${a.note}` : ""}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setTimes({ checkInAt: toLocalInput(a.checkInAt), checkOutAt: toLocalInput(a.checkOutAt), note: a.note ?? "" });
                    setDialog({ kind: "correct", record: a });
                  }}
                >
                  Correct times
                </Button>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Messages" description="The volunteer sees everything here except staff-only notes. Every change above is recorded as a line in this thread.">
        <VolunteerThread messages={v.messages} viewer="staff" volunteerId={v.id} />
      </SectionCard>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard title="Details">
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt className="text-charcoal-500">Emergency contact</dt>
            <dd>
              {v.emergencyContactName} ({v.emergencyContactPhone})
            </dd>
            <dt className="text-charcoal-500">T-shirt</dt>
            <dd>{v.tShirtSize}</dd>
            <dt className="text-charcoal-500">Availability</dt>
            <dd>{(v.availability ?? []).join(", ") || "—"}</dd>
            <dt className="text-charcoal-500">Languages</dt>
            <dd>{v.languagesSpoken ?? "—"}</dd>
            <dt className="text-charcoal-500">Dietary</dt>
            <dd>{v.dietaryRestrictions ?? "—"}</dd>
            <dt className="text-charcoal-500">First aid</dt>
            <dd>{v.medicalCertification ? "Certified" : "No"}</dd>
          </dl>
        </SectionCard>
        <SectionCard title="Incidents reported">
          {v.incidents.length === 0 ? (
            <p className="text-sm text-charcoal-600">None.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {v.incidents.map((i) => (
                <li key={i.id}>
                  <Badge tone={i.isSos ? "error" : "neutral"}>{i.isSos ? "SOS" : i.type.replace(/_/g, " ")}</Badge> {i.location} · {i.status.toLowerCase()} · {when(i.createdAt)}
                </li>
              ))}
            </ul>
          )}
          <Link href="/admin/live-race" className="mt-3 inline-block text-sm font-semibold text-brand-red hover:underline">
            Open Live Race
          </Link>
        </SectionCard>
      </div>

      <Modal open={dialog?.kind === "reject"} onClose={() => setDialog(null)} title={status === "approved" ? `Remove ${v.fullName} from the team` : `Reject ${v.fullName}`}>
        <div className="space-y-3">
          <p className="text-sm text-charcoal-700">
            Upcoming shifts are cancelled and an open check-in is closed. They can re-appeal from their dashboard.
          </p>
          <Field htmlFor="vol-reason" label="Reason (the volunteer sees it)" required={status === "approved"}>
            <Textarea id="vol-reason" rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDialog(null)}>
              Back
            </Button>
            <Button
              type="button"
              loading={busy === "reject"}
              disabled={Boolean(busy) || (status === "approved" && note.trim().length < 3)}
              onClick={() => act("reject", () => staffVolunteerDecisionAction(v.id, "reject", note, v.updatedAt), `${v.fullName} ${status === "approved" ? "removed" : "rejected"} and told why.`)}
            >
              {status === "approved" ? "Remove" : "Reject"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={dialog?.kind === "edit"} onClose={() => setDialog(null)} title={`Details for ${v.fullName}`} size="lg">
        <VolunteerDetailsForm volunteer={v} viewer="staff" onDone={() => setDialog(null)} />
      </Modal>

      <Modal open={dialog?.kind === "addShift"} onClose={() => setDialog(null)} title={`New shift for ${v.fullName}`} size="lg">
        <ShiftForm
          stations={data.options.stations}
          races={data.options.races}
          submitLabel="Send shift"
          onCancel={() => setDialog(null)}
          onSubmit={(payload) => act("shift", () => createVolunteerShiftAction(v.id, payload), "Shift sent. The volunteer has been asked to confirm.")}
        />
      </Modal>

      {dialog?.kind === "editShift" ? (
        <Modal open onClose={() => setDialog(null)} title="Change shift" size="lg">
          <ShiftForm
            stations={data.options.stations}
            races={data.options.races}
            shift={dialog.shift}
            submitLabel="Save shift"
            onCancel={() => setDialog(null)}
            onSubmit={(payload) => act("shift", () => updateVolunteerShiftAction(dialog.shift.id, payload), "Shift saved. The volunteer has been told.")}
          />
        </Modal>
      ) : null}

      {dialog?.kind === "cancelShift" ? (
        <Modal open onClose={() => setDialog(null)} title="Cancel shift">
          <div className="space-y-3">
            <p className="text-sm text-charcoal-700">
              {dialog.shift.station.name}, {shiftWhen(dialog.shift)}.
            </p>
            <Field htmlFor="cancel-reason" label="Reason (the volunteer sees it)" required>
              <Textarea id="cancel-reason" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <p className="text-xs text-charcoal-500">
              Made by mistake? Delete it completely instead. Any check-ins on it stay in Attendance as hours without a shift.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="tertiary"
                loading={busy === "deleteShift"}
                disabled={Boolean(busy)}
                onClick={() => act("deleteShift", () => deleteVolunteerShiftAction(dialog.shift.id), "Shift deleted.")}
              >
                Delete completely
              </Button>
              <Button type="button" variant="secondary" onClick={() => setDialog(null)}>
                Keep it
              </Button>
              <Button
                type="button"
                loading={busy === "cancel"}
                disabled={Boolean(busy) || note.trim().length < 3}
                onClick={() => act("cancel", () => cancelVolunteerShiftAction(dialog.shift.id, note, dialog.shift.updatedAt), "Shift cancelled. The volunteer has been told.")}
              >
                Cancel shift
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}

      {dialog?.kind === "correct" ? (
        <Modal open onClose={() => setDialog(null)} title="Correct check-in times">
          <div className="space-y-3">
            <Field htmlFor="corr-in" label="Checked in (India time)">
              <TextInput id="corr-in" type="datetime-local" value={times.checkInAt} onChange={(e) => setTimes({ ...times, checkInAt: e.target.value })} />
            </Field>
            <Field htmlFor="corr-out" label="Checked out (India time)" hint="Leave empty if they are still on site.">
              <TextInput id="corr-out" type="datetime-local" value={times.checkOutAt} onChange={(e) => setTimes({ ...times, checkOutAt: e.target.value })} />
            </Field>
            <Field htmlFor="corr-note" label="Note">
              <TextInput id="corr-note" maxLength={200} value={times.note} onChange={(e) => setTimes({ ...times, note: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setDialog(null)}>
                Back
              </Button>
              <Button
                type="button"
                loading={busy === "correct"}
                disabled={Boolean(busy) || !times.checkInAt}
                onClick={() =>
                  act(
                    "correct",
                    () =>
                      correctVolunteerAttendanceAction(dialog.record.id, {
                        checkInAt: fromLocalInput(times.checkInAt),
                        checkOutAt: times.checkOutAt ? fromLocalInput(times.checkOutAt) : "",
                        note: times.note,
                        version: dialog.record.updatedAt,
                      }),
                    "Times corrected. The volunteer has been told.",
                  )
                }
              >
                Save times
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
