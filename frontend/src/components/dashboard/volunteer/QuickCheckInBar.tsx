"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuLogIn, LuLogOut, LuMapPin, LuRadio } from "react-icons/lu";
import { volunteerCheckIn, volunteerCheckOut } from "@/app/actions/dashboard";
import { Badge, Button, Notice, cn } from "@/components/ui";
import { formatDuration, formatTime } from "@/lib/event";
import { currentPosition, watchGeoPosition } from "./geo";

type Duty = "OFF_DUTY" | "ON_DUTY" | "ON_BREAK";

/**
 * Prominent one-tap Check-in / Check-out bar placed at the very top of the Volunteer Dashboard
 * so volunteers on the ground can mark attendance in one second without hunting through sub-pages.
 */
export function QuickCheckInBar({
  dutyStatus,
  checkInOpen,
  checkedInAt,
  stationName,
  shiftLabel,
  activeShiftEndsAt,
}: {
  dutyStatus: Duty;
  checkInOpen: boolean;
  checkedInAt: string | null;
  stationName: string | null;
  shiftLabel: string | null;
  activeShiftEndsAt?: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [autoGps, setAutoGps] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const attemptRef = useRef(false);

  const checkedIn = Boolean(checkedInAt);

  useEffect(() => {
    if (!checkedInAt) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [checkedInAt]);

  useEffect(() => {
    if (!autoGps || checkedIn || !checkInOpen) return;
    setGpsStatus("Watching GPS… move within your station radius.");
    attemptRef.current = false;
    let lastAttempt = 0;
    return watchGeoPosition(
      (pos) => {
        setGpsStatus(`GPS active (±${pos.accuracyM} m). Checking location…`);
        const t = Date.now();
        if (attemptRef.current || t - lastAttempt < 12_000) return;
        lastAttempt = t;
        attemptRef.current = true;
        volunteerCheckIn(pos)
          .then((res) => {
            if (res.success) {
              setAutoGps(false);
              setGpsStatus(null);
              setError("");
              router.refresh();
            } else {
              setGpsStatus(`GPS active (±${pos.accuracyM} m) — ${res.error ?? "not at station yet"}`);
            }
          })
          .finally(() => {
            attemptRef.current = false;
          });
      },
      (msg) => setGpsStatus(msg),
    );
  }, [autoGps, checkedIn, checkInOpen, router]);

  function handleCheckIn() {
    setError("");
    startTransition(async () => {
      const geo = await currentPosition();
      const res = await volunteerCheckIn(geo);
      if (!res.success) setError(res.error ?? "Could not check in.");
      else router.refresh();
    });
  }

  function handleCheckOut() {
    setError("");
    startTransition(async () => {
      const res = await volunteerCheckOut();
      if (!res.success) setError(res.error ?? "Could not check out.");
      else router.refresh();
    });
  }

  const elapsed =
    checkedInAt && now ? formatDuration(Math.max(0, (now - new Date(checkedInAt).getTime()) / 1000)) : null;

  const shiftEnded =
    checkedIn && activeShiftEndsAt && now ? now > new Date(activeShiftEndsAt).getTime() : false;
  const checkInExpired =
    !checkedIn && activeShiftEndsAt && now ? now > new Date(activeShiftEndsAt).getTime() : false;
  const canCheckIn = checkInOpen && !checkInExpired;

  useEffect(() => {
    if (checkedInAt || !activeShiftEndsAt) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 15_000);
    return () => clearInterval(id);
  }, [checkedInAt, activeShiftEndsAt]);

  return (
    <section
      aria-label="Quick attendance check-in"
      className={cn(
        "rounded-card border p-4 shadow-sm sm:p-5",
        checkedIn
          ? "border-emerald-200 bg-emerald-50/60"
          : checkInOpen
            ? "border-brand-red/30 bg-white"
            : "border-charcoal-200 bg-surface-soft",
      )}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "h-2.5 w-2.5 rounded-full",
                checkedIn ? (dutyStatus === "ON_BREAK" ? "bg-amber-500" : "bg-emerald-600") : checkInOpen ? "bg-brand-red" : "bg-charcoal-400",
              )}
              aria-hidden
            />
            <span className="text-base font-bold text-charcoal-900">
              {checkedIn ? (dutyStatus === "ON_BREAK" ? "On break" : "Checked in · On duty") : "Attendance Check-in"}
            </span>
            {checkedIn ? (
              <Badge tone="success">
                <LuRadio className="h-3 w-3" aria-hidden /> {elapsed ?? "Active"}
              </Badge>
            ) : checkInOpen ? (
              <Badge tone="brand">Ready now</Badge>
            ) : (
              <Badge tone="neutral">No active shift</Badge>
            )}
          </div>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-charcoal-600">
            <span className="inline-flex items-center gap-1 font-medium text-charcoal-800">
              <LuMapPin className="h-3.5 w-3.5 text-brand-red" aria-hidden />
              {stationName ?? "No station assigned yet"}
            </span>
            <span aria-hidden>·</span>
            <span>
              {checkedInAt ? `Checked in at ${formatTime(checkedInAt)}` : shiftLabel ?? "Check-in opens 2 hours before your shift"}
            </span>
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {checkedIn ? (
            <Button size="lg" variant="secondary" icon={LuLogOut} loading={pending} onClick={handleCheckOut} className="w-full sm:w-auto whitespace-nowrap">
              Check out
            </Button>
          ) : (
            <Button
              size="lg"
              variant="primary"
              icon={LuLogIn}
              loading={pending}
              disabled={!canCheckIn}
              onClick={handleCheckIn}
              className="w-full sm:w-auto whitespace-nowrap"
            >
              {checkInExpired ? "Shift ended" : "Check in now"}
            </Button>
          )}
          <Link href="/dashboard/volunteer/shift" className="text-xs font-semibold text-charcoal-600 hover:text-brand-red hover:underline px-1">
            Full shift details
          </Link>
        </div>
      </div>

      {!checkedIn && checkInOpen ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-charcoal-100 pt-3 text-xs">
          <label className="flex cursor-pointer items-center gap-2 font-semibold text-charcoal-700">
            <input
              type="checkbox"
              checked={autoGps}
              onChange={(e) => {
                setAutoGps(e.target.checked);
                if (!e.target.checked) setGpsStatus(null);
              }}
              className="h-4 w-4 accent-brand-red"
            />
            Auto check-in when I reach my station (GPS)
          </label>
          {gpsStatus ? <span className="text-charcoal-600">{gpsStatus}</span> : null}
        </div>
      ) : null}

      {shiftEnded && activeShiftEndsAt ? (
        <div className="mt-3">
          <Notice tone="warning" title={`Your shift ended at ${formatTime(activeShiftEndsAt)}`}>
            Please tap <strong>Check out</strong> so your volunteer hours are recorded accurately for your certificate.
          </Notice>
        </div>
      ) : null}

      {error ? (
        <div className="mt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}
    </section>
  );
}
