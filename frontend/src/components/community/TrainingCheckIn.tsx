"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LuCheck, LuMapPin } from "react-icons/lu";
import { checkInAction } from "@/app/actions/training";
import { manageHref } from "@/components/community/CommunityParts";
import { Alert, Chip, primary } from "@/components/community/ui";
import { precisePosition } from "@/components/dashboard/volunteer/geo";
import type { ApiMyTraining } from "@/lib/api";
import { STATUS_LABEL, WEEKDAYS, clock, sessionLabel, type AttendanceStatus } from "@/lib/attendance";

const TONE: Record<AttendanceStatus, "good" | "warn" | "bad" | "ink"> = { PRESENT: "good", LATE: "warn", ABSENT: "bad", NOT_YET: "ink" };

const time12 = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

/** A member's side of training: mark attendance while a session is open, and their own history. */
export default function TrainingCheckIn({ communityId, training: t }: { communityId: string; training: ApiMyTraining }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const marked = t.open && (t.open.status === "PRESENT" || t.open.status === "LATE");

  async function mark() {
    setBusy(true);
    setError(null);
    const position = await precisePosition();
    if ("error" in position) {
      setBusy(false);
      return setError(position.error);
    }
    const res = await checkInAction(communityId, position);
    setBusy(false);
    if (!res.success) return setError(res.error ?? "Could not mark your attendance.");
    router.refresh();
  }

  return (
    <section aria-labelledby="training" className="rounded-xl border border-[var(--rd-line)] bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="training" className="text-[15px] font-semibold">
          Training attendance
        </h2>
        {t.canManage ? (
          <Link href={manageHref(communityId, "attendance")} className="text-[13px] font-medium text-[var(--rd-accent)] hover:underline">
            Take attendance or add a session
          </Link>
        ) : null}
      </div>

      {t.slots.length > 0 && !t.open ? (
        <p className="mt-1 text-[13px] text-[var(--rd-text)]">
          {t.slots.map((s) => `${WEEKDAYS[s.weekday]} ${time12(s.start)} to ${time12(s.end)}`).join(", ")}
        </p>
      ) : null}

      <div className="mt-3 space-y-3">
        {!t.locationSet ? (
          <p className="text-[13px] text-[var(--rd-mute)]">Attendance starts once the ground location is set.</p>
        ) : t.open ? (
          <div className="rounded-lg border border-[var(--rd-line)] p-3">
            <p className="text-[14px] font-medium">{sessionLabel(t.open)}</p>
            <p className="text-[13px] text-[var(--rd-mute)]">
              Attendance is open from {clock(t.open.opensAt)} to {clock(t.open.closesAt)}.
            </p>
            {marked ? (
              <p className="mt-2 flex items-center gap-1.5 text-[14px] font-medium text-[#05603A]">
                <LuCheck className="h-4 w-4" aria-hidden /> Attendance marked{t.open.status === "LATE" ? " (late)" : ""}
              </p>
            ) : t.open.removed ? (
              <p className="mt-2 text-[13px] text-[#B4141A]">A manager removed your attendance for this session.</p>
            ) : (
              <>
                <button type="button" onClick={() => void mark()} disabled={busy} className={`${primary} mt-2 !h-12 w-full !text-[16px] sm:w-auto sm:!px-8`}>
                  <LuMapPin className="h-4 w-4" aria-hidden /> {busy ? "Checking your location..." : "Mark attendance"}
                </button>
                <p className="mt-2 text-[12px] text-[var(--rd-mute)]">
                  Turn on GPS and be within {t.radiusM} m of the ground. Your location is checked once and not saved.
                </p>
              </>
            )}
          </div>
        ) : (
          <p className="text-[13px] text-[var(--rd-mute)]">
            {t.next ? `Next session: ${sessionLabel(t.next)}. Mark attendance from ${clock(t.next.opensAt)} to ${clock(t.next.closesAt)}.` : "No training session is scheduled yet."}
          </p>
        )}
        {error ? <Alert tone="bad">{error}</Alert> : null}
      </div>

      {t.history.length > 0 ? (
        <details className="mt-3">
          <summary className="cursor-pointer text-[13px] font-medium text-[var(--rd-ink)]">
            My attendance: {t.attended} of {t.total}
          </summary>
          <ul className="mt-2 divide-y divide-[var(--rd-line)]">
            {t.history.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                <span className="min-w-0 text-[var(--rd-text)]">{sessionLabel(h)}</span>
                <Chip tone={TONE[h.status]}>{STATUS_LABEL[h.status]}</Chip>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
