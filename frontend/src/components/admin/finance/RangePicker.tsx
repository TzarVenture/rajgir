"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { LuCalendarRange } from "react-icons/lu";
import type { ApiPaymentAnalytics } from "@/lib/api";
import { Button, cn } from "@/components/ui";
import { RANGE_PRESETS, describeRange, rangeHref } from "@/lib/admin/analyticsRange";

const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/**
 * Date-range filter for the finance pages, in one row above the charts. Presets are links and the
 * custom range is a plain GET form, so every view has its own URL (bookmarkable, shareable,
 * back-button friendly) and the server loads exactly that range.
 */
export function RangePicker({ path, range, actions }: { path: string; range: ApiPaymentAnalytics["range"]; actions?: ReactNode }) {
  const [custom, setCustom] = useState(range.key === "custom");
  const loaded = range.from !== "";

  return (
    <div className="space-y-3 rounded-xl border border-[#e6e6eb] bg-white p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap items-center gap-1.5" aria-label="Date range">
          {RANGE_PRESETS.map((p) => {
            const selected = !custom && range.key === p.key;
            return (
              <Link
                key={p.key}
                href={rangeHref(path, { range: p.key })}
                aria-current={selected ? "page" : undefined}
                title={`Show the ${p.long}`}
                onClick={() => setCustom(false)}
                className={cn(
                  "inline-flex h-9 min-w-[3rem] items-center justify-center rounded-lg border px-3 text-sm font-semibold transition-colors",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red",
                  selected ? "border-brand-red bg-brand-red-light text-brand-red-dark" : "border-charcoal-300 bg-white text-charcoal-700 hover:border-charcoal-400 hover:bg-charcoal-50",
                )}
              >
                {p.label}
              </Link>
            );
          })}
          <button
            type="button"
            aria-pressed={custom}
            aria-controls="finance-custom-range"
            onClick={() => setCustom((v) => !v)}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition-colors",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red",
              custom ? "border-brand-red bg-brand-red-light text-brand-red-dark" : "border-charcoal-300 bg-white text-charcoal-700 hover:border-charcoal-400 hover:bg-charcoal-50",
            )}
          >
            <LuCalendarRange className="h-4 w-4" aria-hidden />
            Custom
          </button>
        </nav>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>

      {custom ? (
        <form id="finance-custom-range" method="get" action={path} className="flex flex-wrap items-end gap-3 border-t border-[#eeeef2] pt-3">
          <label className="text-xs font-semibold text-charcoal-700">
            From
            <input
              type="date"
              name="from"
              required
              max={todayIST()}
              defaultValue={range.key === "custom" ? range.from : undefined}
              className="mt-1 block h-9 rounded-lg border border-charcoal-300 px-2 text-sm font-normal text-charcoal-900 focus:border-brand-red focus:outline-none focus:ring-2 focus:ring-brand-red/20"
            />
          </label>
          <label className="text-xs font-semibold text-charcoal-700">
            To
            <input
              type="date"
              name="to"
              required
              max={todayIST()}
              defaultValue={range.key === "custom" ? range.to : undefined}
              className="mt-1 block h-9 rounded-lg border border-charcoal-300 px-2 text-sm font-normal text-charcoal-900 focus:border-brand-red focus:outline-none focus:ring-2 focus:ring-brand-red/20"
            />
          </label>
          <Button type="submit" size="sm" variant="primary">
            Apply
          </Button>
          <p className="basis-full text-xs text-charcoal-500">Days are India time (IST). A range can cover up to two years.</p>
        </form>
      ) : null}

      {loaded ? (
        <p className="text-xs text-charcoal-600">
          Showing <span className="font-semibold text-charcoal-900">{describeRange(range)}</span>
          {range.previous ? <> · compared with the {range.days} days before</> : null}
        </p>
      ) : null}
    </div>
  );
}
