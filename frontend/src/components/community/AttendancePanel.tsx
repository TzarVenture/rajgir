"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LuChevronDown, LuDownload, LuMapPin, LuPencil, LuPlus, LuX } from "react-icons/lu";
import { addSessionAction, cancelSessionAction, deleteSessionAction, markAttendanceAction, saveScheduleAction, updateSessionAction } from "@/app/actions/training";
import { updateCommunityAction } from "@/app/actions/community";
import ConfirmDialog from "@/components/chat/ConfirmDialog";
import { manageHref } from "@/components/community/CommunityParts";
import { fromDraft, toDraft } from "@/components/community/Grounds";
import SessionDialog, { addMinutes, dayAfter, timeNow, type SessionForm, type SessionResult } from "@/components/community/SessionDialog";
import { Alert, Avatar, Chip, Field, Modal, field, primary, secondary, textarea } from "@/components/community/ui";
import { precisePosition } from "@/components/dashboard/volunteer/geo";
import type { ApiCommunityDetail, ApiTrainingReport, ApiTrainingSlot } from "@/lib/api";
import { STATUS_LABEL, WEEKDAYS, clock, formatPoint, istDay, sessionDay, toCsv, type AttendanceStatus } from "@/lib/attendance";

const TONE: Record<AttendanceStatus, "good" | "warn" | "bad" | "ink"> = { PRESENT: "good", LATE: "warn", ABSENT: "bad", NOT_YET: "ink" };
const PERIODS = [7, 30, 90, 365];
/** The reason saved for a one-tap "Mark present". */
const MARKED = "Marked by manager";
const card = "rounded-xl border border-[var(--rd-line)] bg-white";
const link = "cursor-pointer text-[13px] font-medium text-[var(--rd-accent)] hover:underline disabled:opacity-50";

type Session = ApiTrainingReport["sessions"][number];
type Mark = Session["marks"][number];
type Run = (action: () => Promise<{ success: boolean; error?: string }>) => Promise<boolean>;

const times = (s: Session) => `${clock(s.startsAt)} to ${clock(s.endsAt)}`;
const here = (m: Mark) => m.status === "PRESENT" || m.status === "LATE";
/** Only a one-off session with nothing recorded can be moved; any session can be deleted. */
const canChange = (s: Session) => s.extra && !s.marks.some((m) => m.markedAt || m.byManager);

/**
 * Attendance for the owner and admins, ordered by what they open it for: today's session and who is
 * there, then what is coming, the weekly days, and the records.
 */
export default function AttendancePanel({ community: c, report, days }: { community: ApiCommunityDetail; report: ApiTrainingReport; days: number }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<SessionForm | null>(null);
  const [removing, setRemoving] = useState<{ session: Session; mark: Mark } | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; message: string; action: () => Promise<{ success: boolean; error?: string }> } | null>(null);
  const [view, setView] = useState<"history" | "members">("history");
  const [allUpcoming, setAllUpcoming] = useState(false);
  // Read once, so rows do not move under the reader while they work.
  const [now] = useState(() => Date.now());

  const people = new Map(report.members.map((m) => [m.userId, m]));
  const today = istDay(new Date(now));
  const dayOf = (s: Session) => istDay(new Date(s.startsAt));
  const byStart = [...report.sessions].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const todays = byStart.filter((s) => dayOf(s) === today);
  const upcoming = byStart.filter((s) => dayOf(s) > today);
  const past = byStart.filter((s) => dayOf(s) < today).reverse();
  const hasPoint = c.ground?.latitude != null && c.ground.longitude != null;
  const frozen = c.frozen;

  const run: Run = async (action) => {
    setBusy(true);
    setError(null);
    const res = await action();
    setBusy(false);
    if (!res.success) {
      setError(res.error ?? "Something went wrong. Try again.");
      return false;
    }
    router.refresh();
    return true;
  };

  const open = (next: SessionForm) => {
    setError(null);
    setForm(next);
  };

  const startNow = () => {
    const start = timeNow();
    void run(() => addSessionAction(c.id, { date: dayAfter(0), start, end: addMinutes(start, 60) }));
  };

  async function save(result: SessionResult) {
    if (!form) return;
    let action: () => Promise<{ success: boolean; error?: string }>;
    if (result.repeat === "once") {
      // Only the fields the server takes.
      const { date, start, end, opensBeforeMin, closesBeforeEndMin } = result;
      const when = { date, start, end, opensBeforeMin, closesBeforeEndMin };
      action = form.kind === "once" ? () => updateSessionAction(c.id, form.session.id, when) : () => addSessionAction(c.id, when);
    } else {
      const kept = report.slots.filter((_, i) => !(form.kind === "weekly" && i === form.index));
      const added = result.slots.filter((n) => !kept.some((s) => s.weekday === n.weekday && s.start === n.start));
      action = () => saveScheduleAction(c.id, [...kept, ...added]);
    }
    if (await run(action)) setForm(null);
  }

  function download() {
    const rows: (string | number)[][] = [["Date", "Start", "End", "Member", "Status", "Marked at", "Distance (m)", "Corrected by a manager", "Reason"]];
    for (const s of byStart) {
      if (s.cancelled || new Date(s.startsAt).getTime() > now) continue;
      for (const m of s.marks) {
        rows.push([dayOf(s), clock(s.startsAt), clock(s.endsAt), people.get(m.userId)?.name ?? "", STATUS_LABEL[m.status], m.markedAt ? clock(m.markedAt) : "", m.distanceM ?? "", m.byManager ? "Yes" : "", m.note ?? ""]);
      }
    }
    const url = URL.createObjectURL(new Blob(["﻿", toCsv(rows)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  /** The members of one session, each markable in one tap. */
  const roll = (s: Session) =>
    s.marks.length === 0 ? (
      <p className="py-3 text-[13px] text-[var(--rd-mute)]">No members to mark yet. Add members from the Members tab.</p>
    ) : (
      <ul className="divide-y divide-[var(--rd-line)]">
        {s.marks.map((m) => {
          const person = people.get(m.userId);
          const name = person?.name ?? "Member";
          return (
            <li key={m.userId} className="flex items-center gap-3 py-2.5">
              <Avatar name={name} size="sm" src={person?.avatarUrl} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium">{name}</span>
                <span className="block text-[12px] text-[var(--rd-mute)]">
                  {m.byManager ? (m.note === MARKED ? MARKED : `Changed by manager: ${m.note}`) : m.markedAt ? `${clock(m.markedAt)}, ${m.distanceM} m away` : null}
                </span>
              </span>
              <Chip tone={TONE[m.status]}>{STATUS_LABEL[m.status]}</Chip>
              {!frozen && new Date(s.opensAt).getTime() <= now ? (
                here(m) ? (
                  <button type="button" disabled={busy} onClick={() => { setError(null); setRemoving({ session: s, mark: m }); }} className={`${link} w-24 text-right`}>
                    Remove
                  </button>
                ) : (
                  <button type="button" disabled={busy || new Date(s.startsAt).getTime() > now} onClick={() => void run(() => markAttendanceAction(c.id, s.id, m.userId, true, MARKED))} className={`${link} w-24 text-right`}>
                    Mark present
                  </button>
                )
              ) : null}
            </li>
          );
        })}
      </ul>
    );

  const askDelete = (s: Session) => {
    const marked = s.marks.filter(here).length;
    setConfirm({
      title: "Delete this session?",
      message: `${sessionDay(s.startsAt)}, ${times(s)}.${marked ? ` ${marked} attendance ${marked === 1 ? "record" : "records"} will be deleted for good.` : ""}${s.extra ? "" : " Your other weekly dates stay."}`,
      action: () => deleteSessionAction(c.id, s.id),
    });
  };

  const manage = (s: Session) =>
    frozen ? null : (
      <span className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1">
        {canChange(s) ? (
          <button type="button" onClick={() => open({ kind: "once", session: s })} className={link}>
            Edit
          </button>
        ) : null}
        <button type="button" disabled={busy} onClick={() => void run(() => cancelSessionAction(c.id, s.id, !s.cancelled))} className={link}>
          {s.cancelled ? "Restore" : "Cancel session"}
        </button>
        <button type="button" disabled={busy} onClick={() => askDelete(s)} className={`${link} !text-[#B4141A]`}>
          Delete
        </button>
      </span>
    );

  const status = (s: Session) => {
    if (s.cancelled) return <Chip tone="ink">Cancelled</Chip>;
    if (now > new Date(s.endsAt).getTime()) return <Chip tone="ink">Ended</Chip>;
    if (now > new Date(s.closesAt).getTime()) return <Chip tone="ink">Attendance closed</Chip>;
    if (now >= new Date(s.opensAt).getTime()) return <Chip tone="good">Open now</Chip>;
    return <Chip tone="warn">Later today</Chip>;
  };

  return (
    <div className="space-y-5">
      {!hasPoint ? <NeedsLocation community={c} run={run} busy={busy} /> : null}
      {frozen ? <Alert tone="warn">This community is frozen, so attendance is read-only.</Alert> : null}
      {error && !form && !removing ? <Alert tone="bad">{error}</Alert> : null}

      <section aria-labelledby="today" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="today" className="text-[20px] font-semibold">
            Today
          </h2>
          {!frozen ? (
            <button type="button" onClick={() => open({ kind: "new" })} className={primary}>
              <LuPlus className="h-4 w-4" aria-hidden /> New session
            </button>
          ) : null}
        </div>

        {todays.length === 0 ? (
          <div className={`${card} px-4 py-8 text-center`}>
            <p className="text-[15px] font-medium">No session today</p>
            <p className="mt-1 text-[13px] text-[var(--rd-mute)]">
              {upcoming.find((s) => !s.cancelled) ? `Next: ${sessionDay(upcoming.find((s) => !s.cancelled)!.startsAt)} at ${clock(upcoming.find((s) => !s.cancelled)!.startsAt)}.` : "Nothing is scheduled yet."}
            </p>
            {!frozen ? (
              <button type="button" disabled={busy} onClick={startNow} className={`${secondary} mt-4`}>
                Start a 1 hour session now
              </button>
            ) : null}
          </div>
        ) : (
          todays.map((s) => {
            const present = s.marks.filter(here).length;
            return (
              <article key={s.id} className={`${card} p-4 sm:p-6`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className={`text-[24px] font-semibold leading-tight tabular-nums sm:text-[30px] ${s.cancelled ? "text-[var(--rd-mute)] line-through" : ""}`}>{times(s)}</p>
                  {status(s)}
                </div>
                {!s.cancelled ? (
                  <>
                    <p className="mt-2 text-[14px] text-[var(--rd-text)]">
                      <span className="text-[18px] font-semibold text-[var(--rd-ink)]">{present}</span> of {s.marks.length} here
                    </p>
                    <div className="mt-2 flex gap-1" aria-hidden>
                      {s.marks.slice(0, 40).map((m) => (
                        <span key={m.userId} className={`h-2 flex-1 rounded-full ${m.status === "LATE" ? "bg-[#D29B00]" : here(m) ? "bg-[#05603A]" : "bg-[var(--rd-line)]"}`} />
                      ))}
                    </div>
                    <div className="mt-3">{roll(s)}</div>
                  </>
                ) : null}
                <div className="mt-2 flex justify-end border-t border-[var(--rd-line)] pt-3">{manage(s)}</div>
              </article>
            );
          })
        )}
      </section>

      <section aria-labelledby="coming" className={`${card} p-4 sm:p-6`}>
        <h2 id="coming" className="text-[16px] font-semibold">
          Coming up
        </h2>
        {upcoming.length === 0 ? (
          <p className="mt-2 text-[13px] text-[var(--rd-mute)]">Nothing planned after today.</p>
        ) : (
          <ul className="mt-1 divide-y divide-[var(--rd-line)]">
            {(allUpcoming ? upcoming : upcoming.slice(0, 3)).map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className={s.cancelled ? "text-[var(--rd-mute)] line-through" : ""}>
                  <span className="block text-[14px] font-medium">{sessionDay(s.startsAt)}</span>
                  <span className="block text-[13px] text-[var(--rd-text)]">
                    {times(s)}
                    {s.extra ? ", one time" : ""}
                  </span>
                </span>
                {manage(s)}
              </li>
            ))}
          </ul>
        )}
        {upcoming.length > 3 ? (
          <button type="button" onClick={() => setAllUpcoming(!allUpcoming)} className={link}>
            {allUpcoming ? "Show fewer" : `Show all ${upcoming.length}`}
          </button>
        ) : null}
      </section>

      <WeeklyDays slots={report.slots} disabled={busy || frozen} onAdd={() => open({ kind: "new" })} onEdit={(index) => open({ kind: "weekly", index, slot: report.slots[index] })} onRemove={(index) => {
        const slot = report.slots[index];
        setConfirm({
          title: "Stop this weekly session?",
          message: `${WEEKDAYS[slot.weekday]} at ${clock(`2000-01-01T${slot.start}:00+05:30`)}. Past attendance is kept.`,
          action: () => saveScheduleAction(c.id, report.slots.filter((_, i) => i !== index)),
        });
      }} />

      <section aria-label="Records" className={`${card} p-4 sm:p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-4" role="tablist">
            {(["history", "members"] as const).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`cursor-pointer border-b-2 pb-1 text-[16px] font-semibold ${view === v ? "border-[var(--rd-accent)]" : "border-transparent text-[var(--rd-mute)]"}`}>
                {v === "history" ? "Past sessions" : "By member"}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <select aria-label="Period" value={days} onChange={(e) => router.push(`${manageHref(c.id, "attendance")}&days=${e.target.value}`, { scroll: false })} className={`${field} !w-36`}>
              {PERIODS.map((p) => (
                <option key={p} value={p}>
                  Last {p} days
                </option>
              ))}
            </select>
            <button type="button" onClick={download} disabled={past.length + todays.length === 0} aria-label="Download CSV" title="Download CSV" className={secondary}>
              <LuDownload className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>

        {view === "history" ? (
          past.length === 0 ? (
            <p className="mt-4 text-[13px] text-[var(--rd-mute)]">Past sessions appear here from tomorrow.</p>
          ) : (
            <ul className="mt-2 divide-y divide-[var(--rd-line)]">
              {past.map((s) => (
                <li key={s.id}>
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-center gap-3 py-3">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-medium">{sessionDay(s.startsAt)}</span>
                        <span className="block text-[13px] text-[var(--rd-text)]">{times(s)}</span>
                      </span>
                      <span className="text-[13px] tabular-nums text-[var(--rd-text)]">{s.cancelled ? "Cancelled" : `${s.marks.filter(here).length} of ${s.marks.length}`}</span>
                      <LuChevronDown className="h-4 w-4 text-[var(--rd-mute)] group-open:rotate-180" aria-hidden />
                    </summary>
                    <div className="pb-3">
                      {s.cancelled ? null : roll(s)}
                      <div className="flex justify-end pt-2">{manage(s)}</div>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )
        ) : report.members.length === 0 ? (
          <p className="mt-4 text-[13px] text-[var(--rd-mute)]">No members yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--rd-line)]">
            {report.members.map((m) => (
              <li key={m.userId} className="flex items-center gap-3 py-2.5">
                <Avatar name={m.name} size="sm" src={m.avatarUrl} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">{m.name}</span>
                  <span className="block text-[12px] text-[var(--rd-mute)]">
                    Attended {m.attended} of {m.total}
                    {m.late ? `, late ${m.late}` : ""}
                  </span>
                </span>
                <span className="text-[15px] font-semibold tabular-nums">{m.total ? `${Math.round((m.attended / m.total) * 100)}%` : "-"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {form ? <SessionDialog form={form} busy={busy} error={error} onClose={() => setForm(null)} onSave={(r) => void save(r)} /> : null}
      {removing ? (
        <RemoveDialog
          name={people.get(removing.mark.userId)?.name ?? "this member"}
          busy={busy}
          error={error}
          onClose={() => setRemoving(null)}
          onSave={async (reason) => {
            if (await run(() => markAttendanceAction(c.id, removing.session.id, removing.mark.userId, false, reason))) setRemoving(null);
          }}
        />
      ) : null}
      {confirm ? (
        <ConfirmDialog
          danger
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.title.startsWith("Delete") ? "Delete" : "Yes"}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            void run(confirm.action);
          }}
        />
      ) : null}
    </div>
  );
}

/** Attendance cannot work without the ground's point, so it can be set right here in one tap. */
function NeedsLocation({ community: c, run, busy }: { community: ApiCommunityDetail; run: Run; busy: boolean }) {
  const [locating, setLocating] = useState(false);

  const setHere = async () => {
    setLocating(true);
    const pos = await precisePosition();
    setLocating(false);
    await run(async () => {
      if ("error" in pos) return { success: false, error: pos.error };
      const draft = toDraft(c.ground);
      return updateCommunityAction(c.id, { ground: fromDraft({ ...draft, name: draft.name || "Training ground", point: formatPoint(pos) }) });
    });
  };

  return (
    <div className="rounded-xl border border-[#EBD58A] bg-[#FFF7E0] p-4">
      <p className="text-[15px] font-semibold text-[#7A5B00]">Set the training ground first</p>
      <p className="mt-1 text-[13px] leading-5 text-[#7A5B00]">Members can mark attendance only once the app knows where the ground is. Stand there and tap the button.</p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <button type="button" onClick={() => void setHere()} disabled={busy || locating || c.frozen} className={primary}>
          <LuMapPin className="h-4 w-4" aria-hidden /> {locating ? "Finding you..." : "The ground is where I am"}
        </button>
        <Link href={`${manageHref(c.id, "settings")}#ground`} className="text-[13px] font-medium text-[#7A5B00] underline">
          Enter it another way
        </Link>
      </div>
    </div>
  );
}

function WeeklyDays({ slots, disabled, onAdd, onEdit, onRemove }: { slots: ApiTrainingSlot[]; disabled: boolean; onAdd: () => void; onEdit: (i: number) => void; onRemove: (i: number) => void }) {
  return (
    <section aria-labelledby="weekly" className={`${card} p-4 sm:p-6`}>
      <h2 id="weekly" className="text-[16px] font-semibold">
        Every week
      </h2>
      {slots.length === 0 ? <p className="mt-1 text-[13px] text-[var(--rd-mute)]">If you train on fixed days, add them once. Choose &quot;Every week&quot; in New session.</p> : null}
      <ul className="mt-3 flex flex-wrap gap-2">
        {slots.map((s, i) => (
          <li key={`${s.weekday}-${s.start}`} className="flex items-center gap-1 rounded-lg border border-[var(--rd-line)] py-1 pl-3 pr-1 text-[14px]">
            <span>
              <span className="font-medium">{WEEKDAYS[s.weekday]}</span> {clock(`2000-01-01T${s.start}:00+05:30`)}
            </span>
            <button type="button" disabled={disabled} onClick={() => onEdit(i)} aria-label={`Change ${WEEKDAYS[s.weekday]}`} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--rd-soft)]">
              <LuPencil className="h-4 w-4" aria-hidden />
            </button>
            <button type="button" disabled={disabled} onClick={() => onRemove(i)} aria-label={`Stop ${WEEKDAYS[s.weekday]}`} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--rd-soft)]">
              <LuX className="h-4 w-4" aria-hidden />
            </button>
          </li>
        ))}
        {!disabled ? (
          <li>
            <button type="button" onClick={onAdd} className={secondary}>
              <LuPlus className="h-4 w-4" aria-hidden /> Add
            </button>
          </li>
        ) : null}
      </ul>
    </section>
  );
}

function RemoveDialog({ name, busy, error, onClose, onSave }: { name: string; busy: boolean; error: string | null; onClose: () => void; onSave: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <Modal
      title={`Remove ${name}'s attendance?`}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={secondary}>
            Back
          </button>
          <button type="button" disabled={busy || reason.trim().length < 3} onClick={() => onSave(reason)} className={primary}>
            {busy ? "Saving..." : "Remove"}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {error ? <Alert tone="bad">{error}</Alert> : null}
        <Field label="Why?" hint="The member sees that it was removed.">
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} rows={3} className={textarea} />
        </Field>
      </div>
    </Modal>
  );
}
