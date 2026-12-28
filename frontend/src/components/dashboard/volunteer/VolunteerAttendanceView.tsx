"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LuClock, LuSend } from "react-icons/lu";
import { requestAttendanceFixAction } from "@/app/actions/volunteerOps";
import { Badge, Button, Field, Modal, Notice, StatCard, TextInput, Textarea } from "@/components/ui";
import { AttendanceCalendar } from "@/components/volunteerOps/AttendanceCalendar";
import type { ApiAttendanceCalendar, ApiAttendanceRow } from "@/lib/api";
import { REQUEST_KIND, fromIstInput, istDate, istTime, toIstInput } from "@/lib/volunteerAttendance";

/** Shifts a volunteer can ask to have fixed: ones that started and were missed, left open, or recorded wrongly. */
const FIXABLE = new Set(["MISSED", "NOT_ARRIVED", "NO_CHECKOUT", "COMPLETED"]);

/**
 * The volunteer's attendance: this month's numbers, a calendar of their shifts (present, late, absent...) and, for a
 * shift that went wrong (missed check-in, forgotten check-out, wrong time), a request to the volunteer desk.
 */
export function VolunteerAttendanceView({ data }: { data: ApiAttendanceCalendar }) {
  const router = useRouter();
  const [fixing, setFixing] = useState<ApiAttendanceRow | null>(null);
  const [form, setForm] = useState({ checkInAt: "", checkOutAt: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const s = data.summary;
  const pending = data.requests.filter((r) => r.status === "PENDING");

  function open(row: ApiAttendanceRow) {
    const last = row.attendance[row.attendance.length - 1];
    setForm({
      checkInAt: toIstInput(row.checkInAt ?? row.startsAt),
      checkOutAt: toIstInput(row.checkOutAt ?? last?.checkOutAt ?? row.endsAt),
      reason: "",
    });
    setError(null);
    setFixing(row);
  }

  async function send() {
    if (!fixing) return;
    setBusy(true);
    setError(null);
    // A shift with a check-in fixes that check-in; one without asks for a check-in to be added.
    const target = fixing.attendance.find((a) => !a.checkOutAt || a.autoCheckedOut) ?? fixing.attendance[0];
    const res = await requestAttendanceFixAction({
      shiftId: target ? undefined : (fixing.shiftId ?? undefined),
      attendanceId: target?.id,
      checkInAt: fromIstInput(form.checkInAt),
      checkOutAt: fromIstInput(form.checkOutAt),
      reason: form.reason,
    });
    setBusy(false);
    if (!res.success) return setError(res.error ?? "Not sent.");
    setFixing(null);
    setFlash("Request sent. The volunteer desk will check it and you will get a notification.");
    router.refresh();
  }

  const requestsCard = (
    <section className="space-y-2.5 rounded-card border border-charcoal-200 bg-white p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-charcoal-900">My correction requests</h2>
        {pending.length ? <Badge tone="info">{pending.length} waiting</Badge> : null}
      </div>
      {data.requests.length === 0 ? (
        <p className="rounded-btn border border-dashed border-charcoal-200 bg-surface-soft px-3 py-4 text-center text-xs text-charcoal-500">
          No correction requests yet. Pick a day on the calendar to request a fix if needed.
        </p>
      ) : (
        <ul className="divide-y divide-charcoal-100">
          {data.requests.map((r) => (
            <li key={r.id} className="flex flex-col gap-1 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="font-semibold text-charcoal-900">
                  {REQUEST_KIND[r.kind] ?? r.kind} · {r.station ?? "Station"}
                </p>
                <p className="text-xs text-charcoal-600">
                  {istDate(r.requestedCheckIn)}, {istTime(r.requestedCheckIn)} – {istTime(r.requestedCheckOut)} · “{r.reason}”
                </p>
                {r.decisionNote ? <p className="text-xs text-charcoal-600">Desk: {r.decisionNote}</p> : null}
              </div>
              <Badge tone={r.status === "APPROVED" ? "success" : r.status === "REJECTED" ? "error" : "info"}>
                {r.status === "APPROVED" ? "Approved" : r.status === "REJECTED" ? "Not approved" : "Waiting"}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 items-stretch gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Hours this month" value={s.hours} />
        <StatCard label="Shifts attended" value={s.present} />
        <StatCard label="Late" value={s.late} />
        <StatCard label="Absent" value={s.absent} />
        <div className="col-span-2 flex sm:col-span-1 [&>*]:w-full">
          <StatCard label="Hours in total" value={data.totalHours} hint="Counts towards certificate" />
        </div>
      </div>

      {s.noCheckout ? (
        <Notice tone="warning" title="You are still checked in after your shift ended">
          Check out from your dashboard. If you forget, you are checked out at the shift end time; send a correction below if you left at another time.
        </Notice>
      ) : null}
      {flash ? <Notice tone="success">{flash}</Notice> : null}

      <AttendanceCalendar
        data={data}
        basePath="/dashboard/volunteer/attendance"
        layout="split"
        sideExtra={requestsCard}
        rowActions={(row) =>
          FIXABLE.has(row.state) && row.kind === "SHIFT" ? (
            row.pendingRequest ? (
              <Badge tone="info">Waiting for the desk</Badge>
            ) : (
              <Button type="button" size="sm" variant="secondary" icon={LuClock} onClick={() => open(row)}>
                {row.state === "MISSED" || row.state === "NOT_ARRIVED" ? "I was there: add attendance" : "Fix my times"}
              </Button>
            )
          ) : null
        }
      />

      {fixing ? (
        <Modal
          open
          onClose={() => setFixing(null)}
          title={fixing.state === "MISSED" || fixing.state === "NOT_ARRIVED" ? "Add my attendance" : "Fix my times"}
          footer={
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setFixing(null)} disabled={busy}>
                Cancel
              </Button>
              <Button type="button" icon={LuSend} loading={busy} onClick={send}>
                Send to the volunteer desk
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-charcoal-700">
              {fixing.station}, {istDate(fixing.startsAt)}, shift {istTime(fixing.startsAt)} – {istTime(fixing.endsAt)}. Enter when you really arrived and left (India
              time). The desk checks it with your supervisor.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field htmlFor="fix-in" label="I arrived at" required>
                <TextInput id="fix-in" type="datetime-local" value={form.checkInAt} onChange={(e) => setForm({ ...form, checkInAt: e.target.value })} required />
              </Field>
              <Field htmlFor="fix-out" label="I left at" required>
                <TextInput id="fix-out" type="datetime-local" value={form.checkOutAt} onChange={(e) => setForm({ ...form, checkOutAt: e.target.value })} required />
              </Field>
            </div>
            <Field htmlFor="fix-reason" label="What happened?" required>
              <Textarea
                id="fix-reason"
                rows={3}
                maxLength={500}
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                placeholder="My phone battery died, so I could not check out. Supervisor Amit can confirm."
              />
            </Field>
            {error ? <Notice tone="error">{error}</Notice> : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
