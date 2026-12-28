"use client";

import { useId, useState } from "react";
import { Alert, Modal, field, primary, secondary } from "@/components/community/ui";
import type { ApiTrainingSession, ApiTrainingSessionInput, ApiTrainingSlot } from "@/lib/api";
import { WEEKDAYS, clock, istDay, istTime, sessionDay } from "@/lib/attendance";

export type SessionForm =
  | { kind: "new" }
  | { kind: "once"; session: ApiTrainingSession }
  | { kind: "weekly"; index: number; slot: ApiTrainingSlot };

export type SessionResult = ({ repeat: "once" } & ApiTrainingSessionInput) | { repeat: "weekly"; slots: ApiTrainingSlot[] };

const LENGTHS = [30, 60, 90, 120];
/** The usual and the earliest opening of attendance, in minutes before the start. */
const OPENS_BEFORE = 30;
const MAX_OPENS_BEFORE = 120;
const pad = (n: number) => String(n).padStart(2, "0");
const lengthLabel = (min: number) => (min < 60 ? `${min} min` : `${min / 60} hr`);

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/** HH:MM plus some minutes, never past the end of the day. */
export const addMinutes = (hhmm: string, min: number) => {
  const total = Math.min(toMinutes(hhmm) + min, 23 * 60 + 59);
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
};
/** HH:MM some minutes earlier, going back past midnight if need be. */
const earlier = (hhmm: string, min: number) => {
  const total = (toMinutes(hhmm) - min + 1440) % 1440;
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
};
const minutesBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 60_000);
/** The India time now, rounded down to five minutes, so a session made "now" is already open. */
export const timeNow = () => {
  const t = toMinutes(istTime(new Date().toISOString()));
  return addMinutes("00:00", t - (t % 5));
};
export const dayAfter = (days: number) => istDay(new Date(Date.now() + days * 86_400_000));

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`h-9 cursor-pointer rounded-lg border px-3 text-[14px] font-medium ${on ? "border-[var(--rd-accent)] bg-[var(--rd-accent)] text-white" : "border-[var(--rd-line)] bg-white text-[var(--rd-ink)] hover:bg-[var(--rd-soft)]"}`}
    >
      {children}
    </button>
  );
}

/** A joined switch between a few options. */
function Switch<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; text: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex shrink-0 rounded-lg bg-[var(--rd-soft)] p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`h-10 cursor-pointer rounded-md px-3 text-[13px] font-semibold sm:h-9 ${value === o.value ? "bg-white text-[var(--rd-accent)] shadow-sm" : "text-[var(--rd-mute)] hover:text-[var(--rd-ink)]"}`}
        >
          {o.text}
        </button>
      ))}
    </div>
  );
}

const heading = "text-[13px] font-medium text-[var(--rd-text)]";

/** A 12-hour time picker: hour, minutes, AM or PM. The value stays 24-hour HH:MM. */
function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const hours = Number(value.slice(0, 2));
  const minutes = Number(value.slice(3, 5));
  const pm = hours >= 12;
  const set = (hour12: number, min: number, isPm: boolean) => onChange(`${pad((hour12 % 12) + (isPm ? 12 : 0))}:${pad(min)}`);
  // Every five minutes, plus the current value when it falls between.
  const choices = [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), minutes])].sort((a, b) => a - b);
  const select = `${field} !w-16 !px-2`;

  return (
    <div role="group" aria-label={label} className="space-y-1.5">
      <p className={heading}>{label}</p>
      <div className="flex items-center gap-1.5">
        <select aria-label={`${label} hour`} value={hours % 12 || 12} onChange={(e) => set(Number(e.target.value), minutes, pm)} className={select}>
          {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <span aria-hidden>:</span>
        <select aria-label={`${label} minutes`} value={minutes} onChange={(e) => set(hours % 12 || 12, Number(e.target.value), pm)} className={select}>
          {choices.map((m) => (
            <option key={m} value={m}>
              {pad(m)}
            </option>
          ))}
        </select>
        <Switch label={`${label} AM or PM`} options={[{ value: "AM", text: "AM" }, { value: "PM", text: "PM" }]} value={pm ? "PM" : "AM"} onChange={(half) => set(hours % 12 || 12, minutes, half === "PM")} />
      </div>
    </div>
  );
}

/** One small form for everything: a one-off session, a weekly one, or changing either. */
export default function SessionDialog({
  form,
  busy,
  error,
  onClose,
  onSave,
}: {
  form: SessionForm;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (result: SessionResult) => void;
}) {
  const editing = form.kind !== "new";
  const [initial] = useState(() => {
    if (form.kind === "once") {
      return { date: istDay(new Date(form.session.startsAt)), start: istTime(form.session.startsAt), end: istTime(form.session.endsAt) };
    }
    if (form.kind === "weekly") return { date: dayAfter(0), start: form.slot.start, end: form.slot.end };
    const start = timeNow();
    return { date: dayAfter(0), start, end: addMinutes(start, 60) };
  });
  const [repeat, setRepeat] = useState<"once" | "weekly">(form.kind === "weekly" ? "weekly" : "once");
  const [date, setDate] = useState(initial.date);
  const [days, setDays] = useState<number[]>(() => [form.kind === "weekly" ? form.slot.weekday : new Date(`${initial.date}T00:00:00Z`).getUTCDay()]);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [pickingDate, setPickingDate] = useState(initial.date !== dayAfter(0) && initial.date !== dayAfter(1));
  // Kept as minutes from the start and end, so the time frame moves with the session.
  const [opensBefore, setOpensBefore] = useState(() => {
    if (form.kind === "once") return minutesBetween(form.session.opensAt, form.session.startsAt);
    return form.kind === "weekly" ? (form.slot.opensBeforeMin ?? OPENS_BEFORE) : OPENS_BEFORE;
  });
  const [closesBefore, setClosesBefore] = useState(() => {
    if (form.kind === "once") return minutesBetween(form.session.closesAt, form.session.endsAt);
    return form.kind === "weekly" ? (form.slot.closesBeforeEndMin ?? 0) : 0;
  });

  const length = toMinutes(end) - toMinutes(start);
  /** Moving the start keeps the session the same length. */
  const moveStart = (next: string) => {
    if (length > 0) setEnd(addMinutes(next, length));
    setStart(next);
  };
  const from = earlier(start, opensBefore);
  const until = earlier(end, closesBefore);
  const windowError =
    opensBefore > MAX_OPENS_BEFORE
      ? "Attendance can open from 2 hours before the start, up to the start."
      : closesBefore < 0
        ? "Attendance must close by the end of the session."
        : length + opensBefore - closesBefore <= 0
          ? "Attendance must close after it opens."
          : null;
  // The attendance fields stay folded away while the usual times apply.
  const [changingWindow, setChangingWindow] = useState(() => opensBefore !== OPENS_BEFORE || closesBefore !== 0);
  const showWindow = changingWindow || !!windowError;
  const formId = useId();
  const ready = end > start && !windowError && (repeat === "once" ? !!date : days.length > 0);
  const at = (hhmm: string) => clock(`2000-01-01T${hhmm}:00+05:30`);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    const window = { opensBeforeMin: opensBefore, closesBeforeEndMin: closesBefore };
    if (repeat === "once") onSave({ repeat, date, start, end, ...window });
    else onSave({ repeat, slots: days.map((weekday) => ({ weekday, start, end, ...window })) });
  }

  return (
    <Modal
      wide
      title={editing ? "Change session" : "New session"}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={secondary}>
            Back
          </button>
          <button type="submit" form={formId} disabled={busy || !ready} className={primary}>
            {busy ? "Saving..." : editing ? "Save" : "Create session"}
          </button>
          {/* Last in the markup so it sits above the buttons on a phone, and left of them on wider screens. */}
          <p className="min-w-0 text-[13px] leading-5 text-[var(--rd-text)] sm:order-first sm:mr-auto sm:self-center">
            {ready ? (
              <>
                <span className="font-medium text-[var(--rd-ink)]">{repeat === "once" ? sessionDay(`${date}T12:00:00+05:30`) : `Every ${[...days].sort().map((d) => WEEKDAYS[d].slice(0, 3)).join(", ")}`}</span>
                <span className="block">
                  {at(start)} to {at(end)}
                </span>
              </>
            ) : null}
          </p>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4">
        {editing ? null : (
          <Switch label="How often" options={[{ value: "once", text: "One time" }, { value: "weekly", text: "Every week" }]} value={repeat} onChange={setRepeat} />
        )}

        {repeat === "once" ? (
          <div className="space-y-1.5">
            <p className={heading}>Day</p>
            <div className="flex flex-wrap items-center gap-2">
              {["Today", "Tomorrow"].map((label, i) => (
                <Choice
                  key={label}
                  on={!pickingDate && date === dayAfter(i)}
                  onClick={() => {
                    setDate(dayAfter(i));
                    setPickingDate(false);
                  }}
                >
                  {label}
                </Choice>
              ))}
              <Choice on={pickingDate} onClick={() => setPickingDate(true)}>
                Another day
              </Choice>
              {pickingDate ? <input type="date" aria-label="Date" min={dayAfter(0)} value={date} onChange={(e) => setDate(e.target.value)} className={`${field} !w-40`} /> : null}
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <p className={heading}>{editing ? "Day" : "Days"}</p>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((name, n) => (
                <Choice key={name} on={days.includes(n)} onClick={() => setDays(editing ? [n] : days.includes(n) ? days.filter((d) => d !== n) : [...days, n])}>
                  {name.slice(0, 3)}
                </Choice>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <TimeField label="Starts" value={start} onChange={moveStart} />
          <TimeField label="Ends" value={end} onChange={setEnd} />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--rd-mute)]">
          Length
          {LENGTHS.map((min) => (
            <button
              key={min}
              type="button"
              aria-pressed={length === min}
              onClick={() => setEnd(addMinutes(start, min))}
              className={`cursor-pointer rounded-full border px-3 py-1 ${length === min ? "border-[var(--rd-accent)] bg-[var(--rd-accent)]/10 text-[var(--rd-accent)]" : "border-[var(--rd-line)] text-[var(--rd-ink)] hover:bg-[var(--rd-soft)]"}`}
            >
              {lengthLabel(min)}
            </button>
          ))}
        </div>
        {end <= start ? <Alert tone="warn">The end time must be after the start time, on the same day.</Alert> : null}

        <div className="rounded-lg border border-[var(--rd-line)] p-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[13px] text-[var(--rd-text)]">
              <span className="font-medium text-[var(--rd-ink)]">Attendance</span> {at(from)} to {at(until)}
            </p>
            <button type="button" aria-expanded={showWindow} onClick={() => setChangingWindow(!showWindow)} disabled={!!windowError} className="cursor-pointer text-[13px] font-medium text-[var(--rd-accent)] hover:underline disabled:invisible">
              {showWindow ? "Hide" : "Change"}
            </button>
          </div>
          {showWindow ? (
            // Opening may fall on the evening before, for a session just after midnight.
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <TimeField label="From" value={from} onChange={(v) => setOpensBefore((toMinutes(start) - toMinutes(v) + 1440) % 1440)} />
              <TimeField label="Until" value={until} onChange={(v) => setClosesBefore(toMinutes(end) - toMinutes(v))} />
            </div>
          ) : null}
        </div>
        {end > start && windowError ? <Alert tone="warn">{windowError}</Alert> : null}
        {error ? <Alert tone="bad">{error}</Alert> : null}
      </form>
    </Modal>
  );
}
