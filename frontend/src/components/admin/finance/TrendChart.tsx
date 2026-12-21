"use client";

import { useState, type KeyboardEvent } from "react";
import type { ApiAnalyticsPoint } from "@/lib/api";
import { cn } from "@/components/ui";
import { SERIES, niceScale } from "./format";

export type Granularity = "daily" | "weekly" | "monthly";
export interface TrendSeries {
  key: Granularity;
  points: ApiAnalyticsPoint[];
}

const GRANULARITY_LABEL: Record<Granularity, { tab: string; per: string; column: string }> = {
  daily: { tab: "Daily", per: "day", column: "Day" },
  weekly: { tab: "Weekly", per: "week", column: "Week" },
  monthly: { tab: "Monthly", per: "month", column: "Month" },
};

const NO_POINTS: ApiAnalyticsPoint[] = [];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Short axis label: "21 Dec" (day / week start) or "Dec ’26" (month). */
function axisLabel(p: ApiAnalyticsPoint, g: Granularity): string {
  const m = MONTHS[Number(p.start.slice(5, 7)) - 1];
  if (g === "monthly") return `${m} ’${p.start.slice(2, 4)}`;
  return `${Number(p.start.slice(8, 10))} ${m}`;
}

/**
 * Single-series column chart over time (revenue or payment count) with a day/week/month switch,
 * an average reference line, a hover/keyboard tooltip and a table view. Plain HTML/CSS: no chart
 * library, crisp text at any width.
 */
export function TrendChart({
  title,
  subtitle,
  series,
  metric,
  formatValue,
  formatAxis,
  emptyText,
  defaultGranularity,
}: {
  title: string;
  subtitle?: string;
  series: TrendSeries[];
  metric: "revenue" | "count";
  formatValue: (n: number) => string;
  formatAxis: (n: number) => string;
  emptyText: string;
  defaultGranularity?: Granularity;
}) {
  const available = series.filter((s) => s.points.length > 0);
  const [granularity, setGranularity] = useState<Granularity>(
    available.find((s) => s.key === defaultGranularity)?.key ?? available[0]?.key ?? "monthly",
  );
  const [active, setActive] = useState<number | null>(null);
  const current = available.find((s) => s.key === granularity) ?? available[0];
  const points = current?.points ?? NO_POINTS;

  const valueOf = (p: ApiAnalyticsPoint) => (metric === "revenue" ? p.revenue : p.count);
  const values = points.map(valueOf);
  const total = values.reduce((s, v) => s + v, 0);
  const max = Math.max(0, ...values);
  const avg = points.length ? total / points.length : 0;
  const { top, step } = niceScale(max, metric === "count");
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const labelEvery = Math.max(1, Math.ceil(points.length / 8));
  const per = GRANULARITY_LABEL[granularity].per;
  const activePoint = active !== null ? points[active] : null;

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!points.length) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const delta = e.key === "ArrowRight" ? 1 : -1;
      setActive((i) => Math.min(points.length - 1, Math.max(0, (i ?? (delta > 0 ? -1 : points.length)) + delta)));
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      setActive(e.key === "Home" ? 0 : points.length - 1);
    } else if (e.key === "Escape") {
      setActive(null);
    }
  };

  return (
    <section className="min-w-0 rounded-xl border border-[#e6e6eb] bg-white p-4 shadow-[0_1px_2px_rgba(20,20,26,0.04)] sm:p-5" aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold leading-snug tracking-[-0.01em] text-[#14141a]">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-xs text-[#6b7280]">{subtitle}</p> : null}
        </div>
        {available.length > 1 ? (
          <div className="inline-flex rounded-lg border border-[#e6e6eb] bg-[#f6f6f8] p-0.5" role="group" aria-label="Group by">
            {available.map((s) => (
              <button
                key={s.key}
                type="button"
                aria-pressed={s.key === granularity}
                onClick={() => {
                  setGranularity(s.key);
                  setActive(null);
                }}
                className={cn(
                  "rounded-md px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-red",
                  s.key === granularity ? "bg-white text-[#14141a] shadow-sm" : "text-[#6b7280] hover:text-[#14141a]",
                )}
              >
                {GRANULARITY_LABEL[s.key].tab}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {total === 0 ? (
        <p className="mt-6 rounded-lg border border-dashed border-[#e6e6eb] px-4 py-10 text-center text-[13px] text-[#6b7280]">{emptyText}</p>
      ) : (
        <>
          <p className="mt-2 text-xs text-[#6b7280]">
            <span className="font-semibold text-[#14141a]">{formatValue(total)}</span> in {points.length} {per}
            {points.length === 1 ? "" : "s"} · average <span className="font-semibold text-[#14141a]">{formatValue(Math.round(avg))}</span> per {per}
          </p>

          <div
            className="relative mt-4 flex outline-none focus-visible:ring-2 focus-visible:ring-brand-red/60 focus-visible:ring-offset-2"
            tabIndex={0}
            role="group"
            aria-label={`${title}, ${points.length} ${per}s. Use the left and right arrow keys to read each ${per}.`}
            onKeyDown={onKey}
            onBlur={() => setActive(null)}
            onMouseLeave={() => setActive(null)}
          >
            {/* y-axis */}
            <div className="relative h-56 w-14 shrink-0" aria-hidden>
              {ticks.map((t) => (
                <span
                  key={t}
                  className="absolute right-2 translate-y-1/2 text-[11px] leading-none text-[#767684] tabular-nums"
                  style={{ bottom: `${(t / top) * 100}%` }}
                >
                  {formatAxis(t)}
                </span>
              ))}
            </div>

            <div className="min-w-0 flex-1 overflow-x-auto">
              <div className="relative h-56" style={{ minWidth: `${points.length * 5}px` }}>
                {ticks.map((t) => (
                  <div key={t} className="absolute inset-x-0 border-t border-[#eeeef2]" style={{ bottom: `${(t / top) * 100}%` }} aria-hidden />
                ))}

                <div className="absolute inset-0 flex items-end gap-[2px]">
                  {points.map((p, i) => {
                    const v = valueOf(p);
                    return (
                      <div
                        key={p.start}
                        className="flex h-full min-w-[3px] flex-1 cursor-default items-end justify-center"
                        onMouseEnter={() => setActive(i)}
                        aria-hidden
                      >
                        <div
                          className={cn("w-full max-w-[24px] rounded-t-[4px] transition-opacity", active !== null && active !== i && "opacity-50")}
                          style={{ height: `${(v / top) * 100}%`, backgroundColor: SERIES.blue }}
                        />
                      </div>
                    );
                  })}
                </div>

                {avg > 0 ? (
                  <div className="pointer-events-none absolute inset-x-0 border-t-[1.5px] border-dashed border-[#767684]" style={{ bottom: `${(avg / top) * 100}%` }} aria-hidden />
                ) : null}

                {activePoint ? (
                  <div
                    className="pointer-events-none absolute top-0 z-10 w-max max-w-[220px] -translate-x-1/2 rounded-lg border border-[#e6e6eb] bg-white px-3 py-2 text-xs shadow-lg"
                    style={{ left: `clamp(80px, ${((active! + 0.5) / points.length) * 100}%, calc(100% - 80px))` }}
                    role="status"
                  >
                    <p className="font-semibold text-[#14141a]">{activePoint.label}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-[#454552]">
                      <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: SERIES.blue }} aria-hidden />
                      {metric === "revenue" ? "Revenue" : "Payments"}:{" "}
                      <span className="font-semibold text-[#14141a] tabular-nums">{formatValue(valueOf(activePoint))}</span>
                    </p>
                    <p className="mt-0.5 text-[#6b7280] tabular-nums">
                      {metric === "revenue"
                        ? `${activePoint.count.toLocaleString("en-IN")} payment${activePoint.count === 1 ? "" : "s"}`
                        : `₹${activePoint.revenue.toLocaleString("en-IN")} captured`}
                    </p>
                    {activePoint.refunded > 0 ? (
                      <p className="mt-0.5 text-[#6b7280] tabular-nums">₹{activePoint.refunded.toLocaleString("en-IN")} later refunded</p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="mt-2 flex gap-[2px]" style={{ minWidth: `${points.length * 5}px` }} aria-hidden>
                {points.map((p, i) => (
                  <span key={p.start} className="min-w-[3px] flex-1 overflow-visible whitespace-nowrap text-center text-[11px] text-[#767684]">
                    {i % labelEvery === 0 ? axisLabel(p, granularity) : ""}
                  </span>
                ))}
              </div>
            </div>

            {/* average label lives in its own gutter so it never covers a bar */}
            <div className="relative h-56 w-12 shrink-0" aria-hidden>
              {avg > 0 ? (
                <>
                  <div className="absolute inset-x-0 border-t-[1.5px] border-dashed border-[#767684]" style={{ bottom: `${(avg / top) * 100}%` }} />
                  <span className="absolute left-1 text-[11px] font-medium leading-tight text-[#454552]" style={{ bottom: `calc(${(avg / top) * 100}% + 3px)` }}>
                    Avg
                    <br />
                    {formatAxis(Math.round(avg))}
                  </span>
                </>
              ) : null}
            </div>
          </div>

          <details className="mt-4 text-sm">
            <summary className="cursor-pointer select-none text-xs font-semibold text-[#454552] hover:text-[#14141a]">Show as table</summary>
            <div className="mt-2 max-h-72 overflow-auto rounded-lg border border-[#eeeef2]">
              <table className="w-full text-left text-xs">
                <caption className="sr-only">{title}</caption>
                <thead className="sticky top-0 bg-[#f6f6f8] text-[#454552]">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-semibold">{GRANULARITY_LABEL[granularity].column}</th>
                    <th scope="col" className="px-3 py-2 text-right font-semibold">Revenue</th>
                    <th scope="col" className="px-3 py-2 text-right font-semibold">Payments</th>
                    <th scope="col" className="px-3 py-2 text-right font-semibold">Later refunded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eeeef2] tabular-nums">
                  {points.map((p) => (
                    <tr key={p.start}>
                      <th scope="row" className="px-3 py-1.5 font-medium text-[#14141a]">{p.label}</th>
                      <td className="px-3 py-1.5 text-right">₹{p.revenue.toLocaleString("en-IN")}</td>
                      <td className="px-3 py-1.5 text-right">{p.count.toLocaleString("en-IN")}</td>
                      <td className="px-3 py-1.5 text-right">₹{p.refunded.toLocaleString("en-IN")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
