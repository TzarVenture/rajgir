import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import { cn } from "./cn";

export interface StatStripItem {
  label: string;
  value: ReactNode;
  icon?: IconType;
  hint?: string;
  /** Highlight the icon/value in red for alerts (e.g. overdue items > 0). */
  tone?: "default" | "danger";
}

/**
 * Compact, single-row horizontal KPI strip shared across portals and admin views.
 * Automatically divides into 2 columns on mobile and 3/4 columns on larger screens.
 */
export function StatStrip({ items, className }: { items: StatStripItem[]; className?: string }) {
  const cols =
    items.length <= 2
      ? "sm:grid-cols-2"
      : items.length === 3
        ? "sm:grid-cols-3"
        : "sm:grid-cols-4";

  return (
    <div
      className={cn(
        "grid grid-cols-2 divide-y divide-charcoal-100 overflow-hidden rounded-xl border border-charcoal-200 bg-white sm:divide-x sm:divide-y-0",
        cols,
        className,
      )}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const danger = item.tone === "danger";
        return (
          <div key={item.label} className="flex min-w-0 items-center gap-2.5 px-3.5 py-2.5">
            {Icon ? (
              <Icon
                className={cn("h-4 w-4 shrink-0", danger ? "text-brand-red" : "text-charcoal-400")}
                aria-hidden
              />
            ) : null}
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold uppercase leading-4 tracking-wide text-charcoal-500">
                {item.label}
              </p>
              <p
                className={cn(
                  "truncate text-sm font-bold leading-5 tabular-nums",
                  danger ? "text-brand-red-dark" : "text-charcoal-900",
                )}
              >
                {item.value}
                {item.hint ? (
                  <span className="ml-1 text-[11px] font-normal text-charcoal-500">{item.hint}</span>
                ) : null}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
