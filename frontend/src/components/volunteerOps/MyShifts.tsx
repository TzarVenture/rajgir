"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LuCheck, LuClock, LuExternalLink, LuMapPin, LuPhone, LuX } from "react-icons/lu";
import { confirmVolunteerShiftAction, declineVolunteerShiftAction, sendVolunteerMessageAction } from "@/app/actions/volunteerOps";
import { Badge, Button, Field, Modal, Notice, Textarea } from "@/components/ui";
import type { ApiVolunteerShift } from "@/lib/api";
import { SHIFT_STATUS, raceOf, shiftWhen } from "./labels";

function mapsUrlFor(st: ApiVolunteerShift["station"]): string | null {
  if (st.mapsLink?.trim()) return st.mapsLink.trim();
  if (st.latitude != null && st.longitude != null) {
    return `https://www.google.com/maps/search/?api=1&query=${st.latitude},${st.longitude}`;
  }
  return null;
}

const LATE_OPTIONS = [15, 30, 45] as const;

/**
 * The volunteer's shifts: confirm or decline each one the volunteer desk sends (with a reason), see the station,
 * race, supervisor and instructions, and past or closed shifts with the reason they were closed.
 */
export function MyShifts({ shifts, now }: { shifts: ApiVolunteerShift[]; now: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [declining, setDeclining] = useState<ApiVolunteerShift | null>(null);
  const [reason, setReason] = useState("");
  const [lateShift, setLateShift] = useState<ApiVolunteerShift | null>(null);
  const [lateMins, setLateMins] = useState<number>(15);
  const [lateNote, setLateNote] = useState("");

  const sendRunningLate = async () => {
    if (!lateShift) return;
    setBusy(lateShift.id);
    setFlash(null);
    const extra = lateNote.trim() ? ` Note: ${lateNote.trim()}` : "";
    const msg = `Running ~${lateMins} min late for ${lateShift.station.name} (${shiftWhen(lateShift)}).${extra}`;
    const res = await sendVolunteerMessageAction(msg, "SHIFT", lateShift.id);
    setBusy(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not send running late alert." });
    setFlash({ tone: "success", text: `Volunteer desk notified that you're running ~${lateMins} min late.` });
    setLateShift(null);
    setLateNote("");
    router.refresh();
  };

  const live = (s: ApiVolunteerShift) => s.status === "ASSIGNED" || s.status === "CONFIRMED";
  const upcoming = shifts.filter((s) => live(s) && new Date(s.endsAt).getTime() > now);
  const past = shifts.filter((s) => !upcoming.includes(s)).reverse();
  const waiting = upcoming.filter((s) => s.status === "ASSIGNED").length;

  const confirm = async (s: ApiVolunteerShift) => {
    setBusy(s.id);
    setFlash(null);
    const res = await confirmVolunteerShiftAction(s.id);
    setBusy(null);
    setFlash(res.success ? { tone: "success", text: `Confirmed: ${s.station.name}, ${shiftWhen(s)}.` } : { tone: "error", text: res.error ?? "Could not confirm." });
    if (res.success) router.refresh();
  };

  const decline = async () => {
    if (!declining) return;
    setBusy(declining.id);
    const res = await declineVolunteerShiftAction(declining.id, reason);
    setBusy(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not decline." });
    setFlash({ tone: "success", text: "Declined. The volunteer desk has been told and will follow up." });
    setDeclining(null);
    setReason("");
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {flash ? (
        <Notice tone={flash.tone} title={flash.tone === "success" ? "Saved" : "Not saved"}>
          {flash.text}
        </Notice>
      ) : null}
      {waiting ? (
        <Notice tone="warning" title={`${waiting} shift${waiting === 1 ? "" : "s"} waiting for your answer`}>
          Confirm the shifts you can do, or decline with a reason so the volunteer desk can find someone else.
        </Notice>
      ) : null}

      {upcoming.length === 0 ? (
        <p className="rounded-xl border border-dashed border-charcoal-300 p-5 text-center text-sm text-charcoal-600">
          No upcoming shifts yet. The volunteer desk will send them here, and you will get a notification.
        </p>
      ) : (
        <ul className="space-y-3" aria-label="Upcoming shifts">
          {upcoming.map((s) => (
            <li key={s.id} className="rounded-xl border border-charcoal-200 bg-white p-4 shadow-2xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={SHIFT_STATUS[s.status].tone}>{SHIFT_STATUS[s.status].label}</Badge>
                    <Badge tone="brand">{raceOf(s)}</Badge>
                    <span className="text-xs font-semibold text-charcoal-600">{s.role}</span>
                  </div>
                  <p className="font-bold text-charcoal-900">{shiftWhen(s)}</p>
                  <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-charcoal-700">
                    <LuMapPin className="h-4 w-4 shrink-0 text-brand-red" aria-hidden />
                    <span>
                      {s.station.name}
                      {s.station.sector
                        ? `, ${s.station.sector.trim().toLowerCase().startsWith("sector") ? s.station.sector.trim() : `Sector ${s.station.sector.trim()}`}`
                        : ""}
                      {s.station.kmMark != null ? ` (KM ${s.station.kmMark})` : ""}
                    </span>
                    {(() => {
                      const mapHref = mapsUrlFor(s.station);
                      return mapHref ? (
                        <a
                          href={mapHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-red hover:underline"
                        >
                          <LuExternalLink className="h-3.5 w-3.5" aria-hidden /> Open in Google Maps
                        </a>
                      ) : null;
                    })()}
                  </p>
                  {s.supervisorName ? (
                    <p className="flex items-center gap-1 text-sm text-charcoal-700">
                      Supervisor: <strong>{s.supervisorName}</strong>
                      {s.supervisorPhone ? (
                        <a href={`tel:${s.supervisorPhone}`} className="ml-1 inline-flex items-center gap-1 font-semibold text-brand-red hover:underline">
                          <LuPhone className="h-3.5 w-3.5" aria-hidden /> {s.supervisorPhone}
                        </a>
                      ) : null}
                    </p>
                  ) : null}
                  {s.instructions ? <p className="whitespace-pre-wrap text-sm text-charcoal-700">{s.instructions}</p> : null}
                  {s.station.notes ? <p className="text-xs text-charcoal-500">Station notes: {s.station.notes}</p> : null}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {s.status === "ASSIGNED" ? (
                    <Button type="button" size="sm" icon={LuCheck} loading={busy === s.id} disabled={Boolean(busy)} onClick={() => confirm(s)}>
                      Confirm
                    </Button>
                  ) : null}
                  {live(s) ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon={LuClock}
                      disabled={Boolean(busy)}
                      onClick={() => {
                        setLateMins(15);
                        setLateNote("");
                        setLateShift(s);
                      }}
                    >
                      Running late
                    </Button>
                  ) : null}
                  {new Date(s.endsAt).getTime() > now ? (
                    <Button type="button" size="sm" variant="secondary" icon={LuX} disabled={Boolean(busy)} onClick={() => setDeclining(s)}>
                      {s.status === "CONFIRMED" ? "Withdraw" : "Decline"}
                    </Button>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {past.length ? (
        <details className="rounded-xl border border-charcoal-200 bg-white p-4">
          <summary className="cursor-pointer text-sm font-semibold text-charcoal-800">Past and closed shifts ({past.length})</summary>
          <ul className="mt-3 divide-y divide-charcoal-100">
            {past.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  {shiftWhen(s)} · {s.station.name} · {raceOf(s)}
                  {s.statusReason ? <span className="block text-xs text-charcoal-500">Reason: {s.statusReason}</span> : null}
                </span>
                <Badge tone={live(s) ? "neutral" : SHIFT_STATUS[s.status].tone}>{live(s) ? "Finished" : SHIFT_STATUS[s.status].label}</Badge>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <Modal open={Boolean(declining)} onClose={() => setDeclining(null)} title={declining?.status === "CONFIRMED" ? "Withdraw from this shift?" : "Decline this shift"}>
        <div className="space-y-3">
          {declining ? (
            <p className="text-sm text-charcoal-700">
              {declining.station.name}, {shiftWhen(declining)}. The volunteer desk is told at once and it will remain visible on the attendance sheet.
            </p>
          ) : null}
          <Field htmlFor="decline-reason" label="Why can't you do it?" required>
            <Textarea id="decline-reason" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDeclining(null)}>
              Keep the shift
            </Button>
            <Button type="button" onClick={decline} loading={Boolean(busy)} disabled={reason.trim().length < 3 || Boolean(busy)}>
              {declining?.status === "CONFIRMED" ? "Withdraw from shift" : "Decline shift"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(lateShift)} onClose={() => setLateShift(null)} title="Running late?">
        <div className="space-y-3">
          {lateShift ? (
            <p className="text-sm text-charcoal-700">
              Let the volunteer desk know you&apos;re on your way to <strong>{lateShift.station.name}</strong> ({shiftWhen(lateShift)}).
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {LATE_OPTIONS.map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => setLateMins(mins)}
                className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
                  lateMins === mins
                    ? "border-brand-red bg-brand-red text-white"
                    : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
                }`}
              >
                +{mins} min
              </button>
            ))}
          </div>
          <Field htmlFor="late-note" label="Note (optional)">
            <Textarea id="late-note" rows={2} maxLength={200} value={lateNote} onChange={(e) => setLateNote(e.target.value)} placeholder="Stuck in traffic near Gate 2" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setLateShift(null)}>
              Cancel
            </Button>
            <Button type="button" icon={LuClock} onClick={sendRunningLate} loading={Boolean(busy)} disabled={Boolean(busy)}>
              Notify volunteer desk
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
