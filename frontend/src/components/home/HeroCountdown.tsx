"use client";

import { useEffect, useState } from "react";
import { raceStart, timeLeft } from "@/lib/home/countdown";
import type { TimeLeft } from "@/lib/home/countdown";

const pad = (n: number) => String(n).padStart(2, "0");

/** Compact live countdown to the flagship start. Placeholders on the server, ticking after mount, so HTML always matches. */
export function HeroCountdown({ className = "", light = false, startTime }: { className?: string; light?: boolean; /** Earliest category start "HH:MM". */ startTime?: string }) {
  const [left, setLeft] = useState<TimeLeft | null>(null);

  useEffect(() => {
    const target = raceStart(startTime);
    const update = () => setLeft(timeLeft(target, Date.now()));
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [startTime]);

  const cells = [
    { label: "days", value: left ? String(left.days) : "--" },
    { label: "hrs", value: left ? pad(left.hours) : "--" },
    { label: "min", value: left ? pad(left.minutes) : "--" },
    { label: "sec", value: left ? pad(left.seconds) : "--" },
  ];

  return (
    <div className={`flex items-baseline gap-4 ${className}`} role="timer" aria-label="Time to race start">
      {cells.map((c) => (
        <div key={c.label} className="flex items-baseline gap-1">
          <span className={`text-[22px] font-semibold leading-none tabular-nums ${light ? "text-white" : "text-[var(--rd-ink)]"}`}>{c.value}</span>
          <span className={`text-[12px] ${light ? "text-white/75" : "rd-small"}`}>{c.label}</span>
        </div>
      ))}
    </div>
  );
}
