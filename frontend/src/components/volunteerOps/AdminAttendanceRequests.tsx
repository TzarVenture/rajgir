"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuCheck, LuPhone, LuX } from "react-icons/lu";
import { approveAttendanceRequestAction, rejectAttendanceRequestAction } from "@/app/actions/volunteerOps";
import { Badge, Button, Field, Modal, Notice, TextInput, Textarea, cn } from "@/components/ui";
import type { ApiAttendanceRequest } from "@/lib/api";
import { REQUEST_KIND, fromIstInput, istDate, istTime, toIstInput } from "@/lib/volunteerAttendance";

const BASE = "/admin/volunteer-attendance?tab=requests";
const STATUSES = [
  { value: "PENDING", label: "Waiting" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "ALL", label: "All" },
] as const;

type Dialog = { kind: "approve" | "reject"; request: ApiAttendanceRequest } | null;

/**
 * Volunteers' requests to fix a missed check-in or a forgotten check-out. Approving writes the times (staff can adjust
 * them first) into the volunteer's attendance; rejecting needs a short reason, which the volunteer sees.
 */
export function AdminAttendanceRequests({ requests, status }: { requests: ApiAttendanceRequest[]; status: string }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  function open(kind: "approve" | "reject", request: ApiAttendanceRequest) {
    setDialog({ kind, request });
    setCheckIn(toIstInput(request.requestedCheckIn));
    setCheckOut(toIstInput(request.requestedCheckOut));
    setNote("");
    setError(null);
  }

  async function submit() {
    if (!dialog) return;
    setBusy(true);
    setError(null);
    const res =
      dialog.kind === "approve"
        ? await approveAttendanceRequestAction(dialog.request.id, { checkInAt: fromIstInput(checkIn) || undefined, checkOutAt: fromIstInput(checkOut) || undefined, note: note || undefined })
        : await rejectAttendanceRequestAction(dialog.request.id, note);
    setBusy(false);
    if (!res.success) return setError(res.error ?? "Could not save.");
    setFlash(`${dialog.kind === "approve" ? "Approved" : "Rejected"}: ${dialog.request.volunteer?.fullName ?? "volunteer"} has been told.`);
    setDialog(null);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <nav aria-label="Request status" className="flex flex-wrap gap-2">
        {STATUSES.map((s) => (
          <Link
            key={s.value}
            href={s.value === "PENDING" ? BASE : `${BASE}&status=${s.value}`}
            aria-current={status === s.value ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-semibold",
              status === s.value ? "border-brand-red bg-brand-red text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400",
            )}
          >
            {s.label}
          </Link>
        ))}
      </nav>

      {flash ? <Notice tone="success">{flash}</Notice> : null}

      {requests.length === 0 ? (
        <p className="rounded-card border border-dashed border-charcoal-300 bg-white p-8 text-center text-sm text-charcoal-600">
          {status === "PENDING" ? "No requests waiting. Volunteers can ask for a fix from their My attendance page." : "Nothing here."}
        </p>
      ) : (
        <ul className="space-y-3">
          {requests.map((r) => (
            <li key={r.id} className="rounded-card border border-charcoal-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/volunteer-attendance?volunteer=${r.volunteerId}&month=${(r.shift?.startsAt ?? r.requestedCheckIn).slice(0, 7)}`} className="font-semibold text-charcoal-900 hover:text-brand-red">
                      {r.volunteer?.fullName ?? "Volunteer"}
                    </Link>
                    <Badge tone="info">{REQUEST_KIND[r.kind] ?? r.kind}</Badge>
                    {r.status !== "PENDING" ? <Badge tone={r.status === "APPROVED" ? "success" : "error"}>{r.status === "APPROVED" ? "Approved" : "Rejected"}</Badge> : null}
                  </div>
                  <p className="text-sm text-charcoal-700">
                    {r.shift ? `${r.shift.station.name} · ${r.shift.role} · shift ${istDate(r.shift.startsAt)} ${istTime(r.shift.startsAt)}–${istTime(r.shift.endsAt)}` : (r.station ?? "No shift")}
                  </p>
                  <p className="text-sm text-charcoal-900">
                    Asks for <strong>{istTime(r.requestedCheckIn)}</strong> to <strong>{istTime(r.requestedCheckOut)}</strong> on {istDate(r.requestedCheckIn)}
                    {r.attendance ? (
                      <span className="text-charcoal-600">
                        {" "}
                        (recorded {istTime(r.attendance.checkInAt)}–{r.attendance.checkOutAt ? istTime(r.attendance.checkOutAt) : "no check-out"}
                        {r.attendance.autoCheckedOut ? ", closed at shift end" : ""})
                      </span>
                    ) : null}
                  </p>
                  <p className="rounded-md bg-surface-soft px-3 py-2 text-sm text-charcoal-700">“{r.reason}”</p>
                  <p className="text-xs text-charcoal-500">
                    Sent {istDate(r.createdAt)} {istTime(r.createdAt)}
                    {r.decidedBy ? ` · ${r.status === "APPROVED" ? "approved" : "rejected"} by ${r.decidedBy}` : ""}
                    {r.decisionNote ? ` · “${r.decisionNote}”` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {r.volunteer?.phone ? (
                    <a href={`tel:${r.volunteer.phone}`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-red">
                      <LuPhone className="h-4 w-4" aria-hidden /> Call
                    </a>
                  ) : null}
                  {r.status === "PENDING" ? (
                    <>
                      <Button size="sm" icon={LuCheck} onClick={() => open("approve", r)}>
                        Approve
                      </Button>
                      <Button size="sm" variant="secondary" icon={LuX} onClick={() => open("reject", r)}>
                        Reject
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={Boolean(dialog)}
        onClose={() => (busy ? null : setDialog(null))}
        title={dialog?.kind === "approve" ? "Approve and record these times" : "Reject this request"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialog(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={submit} loading={busy}>
              {dialog?.kind === "approve" ? "Approve" : "Reject"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {dialog?.kind === "approve" ? (
            <>
              <p className="text-sm text-charcoal-600">Change the times if needed (India time). Their hours update straight away.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field htmlFor="req-in" label="Check-in">
                  <TextInput id="req-in" type="datetime-local" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
                </Field>
                <Field htmlFor="req-out" label="Check-out">
                  <TextInput id="req-out" type="datetime-local" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
                </Field>
              </div>
            </>
          ) : null}
          <Field htmlFor="req-note" label={dialog?.kind === "reject" ? "Reason (the volunteer sees this)" : "Note (optional)"}>
            <Textarea id="req-note" rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {error ? <Notice tone="error">{error}</Notice> : null}
        </div>
      </Modal>
    </div>
  );
}
