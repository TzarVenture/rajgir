import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import { LuArrowDownRight, LuArrowUpRight, LuMinus } from "react-icons/lu";
import { cn } from "./cn";

/**
 * Clean, responsive dashboard KPI / stat card.
 * Automatically scales typography so short numbers feel bold and tabular
 * while longer text values (tier names, industries, bands) wrap cleanly
 * without overflowing or colliding with the icon.
 *
 * `delta` adds a period-over-period change ("+12.5% vs previous 30 days"). Direction is shown by
 * an arrow and sign, never by colour alone; `goodWhen` says whether a rise is good news.
 */
export interface StatDelta {
  /** Change in percent; null when the comparison period had nothing (shown as a dash). */
  value: number | null;
  /** What it is compared with, e.g. "vs previous 30 days". */
  caption: string;
  goodWhen?: "up" | "down";
}

export function StatCard({
  label,
  value,
  icon: Icon,
  hint,
  delta,
}: {
  label: string;
  value: ReactNode;
  icon?: IconType;
  hint?: string;
  delta?: StatDelta;
}) {
  const text = typeof value === "string" ? value.trim() : "";
  const isNumericValue =
    typeof value === "number" ||
    (text.length > 0 && text.length <= 12 && /^[\d₹$,.\s/%+-]+$/.test(text));
  const isLongText = typeof value === "string" && !isNumericValue;

  return (
    <div className="flex h-full min-w-0 items-start gap-3 rounded-xl border border-[#e6e6eb] bg-white px-3.5 py-3 shadow-[0_1px_2px_rgba(20,20,26,0.03)] transition-colors hover:border-[#d3d3dc]">
      {Icon ? (
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#eeeef2] bg-[#f6f6f8] text-[#454552]">
          <Icon className="h-4 w-4" aria-hidden />
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] font-semibold uppercase leading-4 tracking-[0.05em] text-[#6b7280]">
          {label}
        </p>
        <p
          className={cn(
            "mt-0.5 min-w-0 break-words text-[#14141a]",
            isLongText
              ? "text-sm font-semibold leading-snug"
              : "text-lg font-bold leading-snug tracking-tight tabular-nums sm:text-xl",
          )}
        >
          {value}
        </p>
        {delta ? <DeltaLine delta={delta} /> : null}
        {hint ? <p className="mt-0.5 text-[11px] leading-4 text-[#767684]">{hint}</p> : null}
      </div>
    </div>
  );
}

function DeltaLine({ delta }: { delta: StatDelta }) {
  if (delta.value === null) {
    // Nothing (₹0) in the comparison period: a percentage would be meaningless.
    return (
      <p className="mt-1.5 text-xs leading-4 text-[#767684]">
        <span aria-hidden>—</span>
        <span className="sr-only">No change figure</span> {delta.caption}
      </p>
    );
  }
  const flat = delta.value === 0;
  const up = delta.value > 0;
  const good = flat ? null : (delta.goodWhen ?? "up") === "up" ? up : !up;
  const Icon = flat ? LuMinus : up ? LuArrowUpRight : LuArrowDownRight;
  const sign = up ? "+" : "";
  return (
    <p className="mt-1.5 flex flex-wrap items-center gap-x-1 text-xs leading-4 text-[#767684]">
      <span
        className={cn(
          "inline-flex items-center gap-0.5 font-semibold tabular-nums",
          good === null ? "text-[#454552]" : good ? "text-[#0f7a3a]" : "text-[#b42318]",
        )}
      >
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {sign}
        {delta.value.toLocaleString("en-IN", { maximumFractionDigits: 1 })}%
      </span>
      <span>{delta.caption}</span>
    </p>
  );
}
