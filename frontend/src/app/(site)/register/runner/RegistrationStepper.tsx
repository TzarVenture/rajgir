"use client";

import React from "react";
import { LuCheck } from "react-icons/lu";
import { cn } from "@/components/ui/cn";

export interface StepperStep {
  label: string;
  /** Short line shown while the step is still ahead. */
  hint: string;
  /** What the runner chose, shown once the step is done (for example "21.1 KM"). */
  summary?: string;
}

/**
 * Three tiles in a row instead of a bare progress bar. A finished tile shows a tick and what was chosen, and can be
 * clicked to go back. The current tile is dark with the accent number. Steps still ahead are quiet and not clickable.
 * `accent` is the colour of the race the runner picked, so the stepper matches the rest of the page.
 */
export default function RegistrationStepper({
  steps,
  current,
  accent,
  onGo,
}: {
  steps: readonly StepperStep[];
  /** 1-based. */
  current: number;
  accent: string;
  onGo: (step: number) => void;
}) {
  return (
    <nav aria-label="Registration progress">
      <ol className="grid grid-cols-3 sm:gap-3">
        {steps.map((s, i) => {
          const n = i + 1;
          const done = n < current;
          const active = n === current;
          return (
            <li
              key={s.label}
              aria-current={active ? "step" : undefined}
              className={cn(
                "relative",
                // Phone: a line from this circle to the next, green once the step is done.
                i < steps.length - 1 && "after:absolute after:left-1/2 after:top-1/2 after:h-0.5 after:w-full after:-translate-y-1/2 sm:after:hidden",
                i < steps.length - 1 && (done ? "after:bg-[#15803D]" : "after:bg-charcoal-200")
              )}
            >
              <button
                type="button"
                disabled={!done}
                onClick={() => onGo(n)}
                className={cn(
                  "group relative z-10 flex h-10 w-full items-center justify-center gap-3 sm:h-[64px] sm:justify-start sm:overflow-hidden sm:rounded-2xl sm:border sm:px-4 text-left transition-colors",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red",
                  active && "text-white sm:border-charcoal-900 sm:bg-charcoal-900 sm:shadow-[0_6px_18px_rgba(17,24,39,0.18)]",
                  done && "cursor-pointer sm:border-charcoal-200 sm:bg-white sm:hover:border-charcoal-400",
                  !done && !active && "cursor-default text-charcoal-400 sm:border-charcoal-200 sm:bg-white/60"
                )}
              >
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 sm:h-8 sm:w-8 items-center justify-center rounded-full text-sm font-bold",
                    done && "bg-[#15803D] text-white",
                    !done && !active && "bg-charcoal-100 text-charcoal-400"
                  )}
                  style={active ? { backgroundColor: accent, color: "#fff" } : undefined}
                >
                  {done ? <LuCheck className="h-4 w-4" aria-label="Done" /> : n}
                </span>
                <span className="sr-only min-w-0 sm:not-sr-only">
                  <span className={cn("block truncate text-sm font-semibold", done && "text-charcoal-900")}>{s.label}</span>
                  <span className={cn("hidden truncate text-xs sm:block", active ? "text-white/70" : done ? "text-charcoal-500" : "text-charcoal-400")}>
                    {done && s.summary ? s.summary : s.hint}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
