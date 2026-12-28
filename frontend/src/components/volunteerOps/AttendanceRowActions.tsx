"use client";

import { useState } from "react";
import { LuLogIn, LuLogOut, LuPencil, LuPlus, LuTrash2 } from "react-icons/lu";
import {
  correctVolunteerAttendanceAction,
  deleteVolunteerShiftAction,
  recordVolunteerAttendanceAction,
  staffVolunteerCheckInAction,
  staffVolunteerCheckOutAction,
} from "@/app/actions/volunteerOps";
import { Button, Field, Modal, Notice, TextInput, Textarea } from "@/components/ui";
import type { ApiAttendanceRow } from "@/lib/api";
import { fromIstInput, istDate, istTime, toIstInput } from "@/lib/volunteerAttendance";

type Dialog = "record" | "edit" | "delete" | null;

/**
 * What staff can do with one register line, in one place:
 *  - on duty / no check-out: Check out now, Edit times
 *  - not arrived yet: Check in now, Record with times
 *  - absent: Record attendance (they were there but never checked in)
 *  - present: Edit times
 *  - any shift: Delete (an open check-in is closed; hours already worked stay in the history)
 * `onDone` reports the result; the page refreshes itself.
 */
export function AttendanceRowActions({ row, onDone, compact = false }: { row: ApiAttendanceRow; onDone: (ok: boolean, message: string) => void; compact?: boolean }) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ checkInAt: "", checkOutAt: "", note: "" });
  const open = row.attendance.find((a) => !a.checkOutAt) ?? null;
  const editable = open ?? row.attendance.find((a) => a.autoCheckedOut) ?? row.attendance[row.attendance.length - 1] ?? null;
  const name = row.volunteer.fullName;

  async function run(fn: () => Promise<{ success: boolean; error?: string }>, ok: string) {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (!res.success) {
      if (dialog) setError(res.error ?? "Not saved.");
      else onDone(false, res.error ?? "Not saved.");
      return;
    }
    setDialog(null);
    onDone(true, ok);
  }

  function openRecord() {
    setForm({ checkInAt: toIstInput(row.startsAt), checkOutAt: toIstInput(row.endsAt), note: "" });
    setError(null);
    setDialog("record");
  }

  function openEdit() {
    if (!editable) return;
    setForm({ checkInAt: toIstInput(editable.checkInAt), checkOutAt: toIstInput(editable.checkOutAt ?? (row.state === "NO_CHECKOUT" ? row.endsAt : null)), note: "" });
    setError(null);
    setDialog("edit");
  }

  const size = "sm" as const;
  return (
    <>
      <div className="flex flex-wrap justify-end gap-1.5">
        {open ? (
          <Button type="button" size={size} variant="secondary" icon={LuLogOut} disabled={busy} onClick={() => run(() => staffVolunteerCheckOutAction(open.id), `${name} checked out.`)}>
            {compact ? "Out" : "Check out"}
          </Button>
        ) : null}
        {row.state === "NOT_ARRIVED" && row.shiftId ? (
          <Button type="button" size={size} icon={LuLogIn} disabled={busy} onClick={() => run(() => staffVolunteerCheckInAction(row.volunteer.id, row.shiftId!), `${name} checked in.`)}>
            {compact ? "In" : "Check in now"}
          </Button>
        ) : null}
        {(row.state === "MISSED" || row.state === "NOT_ARRIVED") && row.shiftId ? (
          <Button type="button" size={size} variant="secondary" icon={LuPlus} disabled={busy} onClick={openRecord}>
            {compact ? "Record" : "Record attendance"}
          </Button>
        ) : null}
        {editable ? (
          <Button type="button" size={size} variant="tertiary" icon={LuPencil} disabled={busy} onClick={openEdit}>
            {compact ? "Edit" : "Edit times"}
          </Button>
        ) : null}
        {row.shiftId ? (
          <Button type="button" size={size} variant="tertiary" icon={LuTrash2} disabled={busy} onClick={() => setDialog("delete")} aria-label={`Delete ${name}'s shift`}>
            {compact ? "" : "Delete shift"}
          </Button>
        ) : null}
      </div>

      {dialog === "record" || dialog === "edit" ? (
        <Modal
          open
          onClose={() => setDialog(null)}
          title={dialog === "record" ? `Record ${name}'s attendance` : `Edit ${name}'s times`}
          footer={
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setDialog(null)} disabled={busy}>
                Cancel
              </Button>
              <Button
                type="button"
                loading={busy}
                onClick={() =>
                  dialog === "record"
                    ? run(
                        () =>
                          recordVolunteerAttendanceAction({
                            volunteerId: row.volunteer.id,
                            shiftId: row.shiftId ?? undefined,
                            checkInAt: fromIstInput(form.checkInAt),
                            checkOutAt: form.checkOutAt ? fromIstInput(form.checkOutAt) : undefined,
                            note: form.note,
                          }),
                        `Attendance recorded for ${name}.`,
                      )
                    : run(
                        () =>
                          correctVolunteerAttendanceAction(editable!.id, {
                            checkInAt: fromIstInput(form.checkInAt),
                            checkOutAt: form.checkOutAt ? fromIstInput(form.checkOutAt) : "",
                            note: form.note || undefined,
                            version: editable!.updatedAt,
                          }),
                        `${name}'s times saved.`,
                      )
                }
              >
                Save
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-charcoal-700">
              {row.station} · {istDate(row.startsAt ?? row.checkInAt)}
              {row.startsAt ? `, shift ${istTime(row.startsAt)} – ${istTime(row.endsAt)}` : ""}. Times are India time; {name} is told about the change.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field htmlFor={`att-in-${row.key}`} label="Check-in" required>
                <TextInput id={`att-in-${row.key}`} type="datetime-local" value={form.checkInAt} onChange={(e) => setForm({ ...form, checkInAt: e.target.value })} required />
              </Field>
              <Field htmlFor={`att-out-${row.key}`} label="Check-out" hint="Leave empty while they are still on site.">
                <TextInput id={`att-out-${row.key}`} type="datetime-local" value={form.checkOutAt} onChange={(e) => setForm({ ...form, checkOutAt: e.target.value })} />
              </Field>
            </div>
            <Field htmlFor={`att-note-${row.key}`} label="Note (optional)">
              <Textarea id={`att-note-${row.key}`} rows={2} maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Supervisor confirmed by phone." />
            </Field>
            {error ? <Notice tone="error">{error}</Notice> : null}
          </div>
        </Modal>
      ) : null}

      {dialog === "delete" ? (
        <Modal
          open
          onClose={() => setDialog(null)}
          title={`Delete ${name}'s shift?`}
          footer={
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setDialog(null)} disabled={busy}>
                Keep it
              </Button>
              <Button type="button" icon={LuTrash2} loading={busy} onClick={() => run(() => deleteVolunteerShiftAction(row.shiftId!), `${name}'s shift deleted.`)}>
                Delete shift
              </Button>
            </div>
          }
        >
          <div className="space-y-2 text-sm text-charcoal-700">
            <p>
              {row.station}, {istDate(row.startsAt)} {istTime(row.startsAt)} – {istTime(row.endsAt)}.
            </p>
            <p>
              {open ? "They are checked in to it: they are checked out now. " : ""}
              Hours already worked stay in their attendance history{row.startsAt && new Date(row.startsAt) > new Date() ? `, and ${name} is told the shift was removed` : ""}.
            </p>
            {error ? <Notice tone="error">{error}</Notice> : null}
          </div>
        </Modal>
      ) : null}
    </>
  );
}
