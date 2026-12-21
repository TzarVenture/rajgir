import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import { cn } from "./cn";

/**
 * Clean, responsive dashboard KPI / stat card.
 * Automatically scales typography so short numbers feel bold and tabular
 * while longer text values (tier names, industries, bands) wrap cleanly
 * without overflowing or colliding with the icon.
 */
export function StatCard({
  label,
  value,
  icon: Icon,
  hint,
}: {
  label: string;
  value: ReactNode;
  icon?: IconType;
  hint?: string;
}) {
  const text = typeof value === "string" ? value.trim() : "";
  const isNumericValue =
    typeof value === "number" ||
    (text.length > 0 && text.length <= 12 && /^[\d₹$,.\s/%+-]+$/.test(text));
  const isLongText = typeof value === "string" && !isNumericValue;

  return (
    <div className="flex h-full min-w-0 flex-col justify-between rounded-xl border border-[#e6e6eb] bg-white p-4 shadow-[0_1px_2px_rgba(20,20,26,0.04)] transition-colors hover:border-[#d3d3dc] sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-[11px] font-semibold uppercase leading-4 tracking-[0.06em] text-[#6b7280]">
          {label}
        </p>
        {Icon ? (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#eeeef2] bg-[#f6f6f8] text-[#454552]">
            <Icon className="h-4 w-4" aria-hidden />
          </span>
        ) : null}
      </div>

      <div className="mt-3 min-w-0">
        <p
          className={cn(
            "min-w-0 break-words text-[#14141a]",
            isLongText
              ? "text-[15px] font-semibold leading-snug sm:text-base"
              : "text-2xl font-bold leading-tight tracking-tight tabular-nums sm:text-[28px]",
          )}
        >
          {value}
        </p>
        {hint ? <p className="mt-1.5 text-xs leading-4 text-[#767684]">{hint}</p> : null}
      </div>
    </div>
  );
}
