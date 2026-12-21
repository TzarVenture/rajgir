import Link from "next/link";
import { LuArrowRight } from "react-icons/lu";
import { cn } from "@/components/ui";

export interface ChartDatum {
  label: string;
  value: number;
  color: string;
  hint?: string;
}

const CARD_BASE =
  "min-w-0 rounded-xl border border-[#e6e6eb] bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,20,26,0.04)]";
const CARD_TITLE = "text-[15px] font-semibold leading-snug tracking-[-0.01em] text-[#14141a]";
const defaultFormat = (value: number) => value.toLocaleString("en-IN");
const KPI_LABEL = "text-[11px] font-semibold uppercase leading-4 tracking-[0.06em] text-[#6b7280]";

/** Crisp horizontal progress bar with percentage and subtitle. */
export function ProgressBarCard({
  title,
  value,
  max,
  color = "#e31b23",
  subtitle,
  rightLabel,
}: {
  title: string;
  value: number;
  max: number;
  color?: string;
  subtitle?: string;
  rightLabel?: string;
}) {
  const safeMax = Math.max(max, 1);
  const pct = Math.min(100, Math.max(0, Math.round((value / safeMax) * 100)));

  return (
    <div className={cn(CARD_BASE, "flex flex-col justify-between")}>
      <div className="flex items-start justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <p className={KPI_LABEL}>{title}</p>
          <p className="mt-1.5 text-2xl font-bold leading-tight tracking-tight text-[#14141a] tabular-nums sm:text-[26px]">
            {value.toLocaleString("en-IN")}
            <span className="ml-1 text-sm font-medium text-[#767684]">/ {max.toLocaleString("en-IN")}</span>
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-[#e6e6eb] bg-[#f6f6f8] px-2.5 py-0.5 text-xs font-semibold text-[#14141a] tabular-nums">
          {rightLabel ?? `${pct}%`}
        </span>
      </div>
      <div
        className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-[#eeeef2]"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full rounded-full transition-[width] duration-500 ease-out"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
      {subtitle ? <p className="mt-2.5 text-xs leading-4 text-[#6b7280]">{subtitle}</p> : null}
    </div>
  );
}

/** Zero-dependency responsive horizontal bar chart for category/status breakdowns. */
export function MiniBarChart({
  title,
  data,
  emptyText = "No data yet.",
  valueSuffix = "",
  formatValue = defaultFormat,
}: {
  title: string;
  data: ChartDatum[];
  emptyText?: string;
  valueSuffix?: string;
  /** Formats each value (e.g. as rupees). Defaults to Indian digit grouping. */
  formatValue?: (value: number) => string;
}) {
  const maxVal = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className={CARD_BASE}>
      <h3 className={CARD_TITLE}>{title}</h3>
      {data.length === 0 ? (
        <p className="mt-4 text-[13px] leading-5 text-[#6b7280]">{emptyText}</p>
      ) : (
        <div className="mt-4 space-y-3.5">
          {data.map((d) => {
            const widthPct = d.value > 0 ? Math.max(3, Math.round((d.value / maxVal) * 100)) : 0;
            return (
              <div key={d.label} className="min-w-0">
                <div className="mb-1.5 flex items-baseline justify-between gap-3">
                  <span className="truncate text-[13px] font-medium text-[#14141a]">{d.label}</span>
                  <span className="shrink-0 text-[13px] font-semibold text-[#14141a] tabular-nums">
                    {formatValue(d.value)}
                    {valueSuffix}
                    {d.hint ? <span className="ml-1 text-xs font-normal text-[#6b7280]">({d.hint})</span> : null}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#eeeef2]">
                  <div
                    className="h-full rounded-full transition-[width] duration-500 ease-out"
                    style={{ width: `${widthPct}%`, backgroundColor: d.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Crisp SVG Donut Chart with live legend and total center readout. */
export function MiniDonutChart({
  title,
  data,
  centerLabel,
  emptyText = "No records yet.",
  formatValue = defaultFormat,
}: {
  title: string;
  data: ChartDatum[];
  centerLabel?: string;
  emptyText?: string;
  /** Formats the centre total and legend values. Defaults to Indian digit grouping. */
  formatValue?: (value: number) => string;
}) {
  const total = data.reduce((sum, d) => sum + d.value, 0);
  const radius = 38;
  const circumference = 2 * Math.PI * radius;

  const segments = data.reduce<Array<ChartDatum & { dash: number; offset: number }>>((acc, d) => {
    const prevUsed = acc.reduce((s, item) => s + item.dash, 0);
    const dash = total > 0 ? (d.value / total) * circumference : 0;
    acc.push({ ...d, dash, offset: prevUsed });
    return acc;
  }, []);

  return (
    <div className={CARD_BASE}>
      <h3 className={CARD_TITLE}>{title}</h3>
      {total === 0 ? (
        <p className="mt-4 text-[13px] leading-5 text-[#6b7280]">{emptyText}</p>
      ) : (
        <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-6">
          <div className="relative h-28 w-28 shrink-0 sm:h-32 sm:w-32">
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
              <circle cx="50" cy="50" r={radius} fill="none" stroke="#eeeef2" strokeWidth="13" />
              {segments.map((s) =>
                s.value > 0 ? (
                  <circle
                    key={s.label}
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="13"
                    strokeDasharray={`${s.dash} ${circumference - s.dash}`}
                    strokeDashoffset={-s.offset}
                  />
                ) : null,
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span
                className={cn(
                  "font-bold leading-none tracking-tight text-[#14141a] tabular-nums",
                  formatValue(total).length > 5 ? "text-base sm:text-lg" : "text-xl sm:text-2xl",
                )}
              >
                {formatValue(total)}
              </span>
              {centerLabel ? (
                <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6b7280]">
                  {centerLabel}
                </span>
              ) : null}
            </div>
          </div>

          <ul className="w-full min-w-0 flex-1 space-y-2.5">
            {data.map((d) => {
              const pct = total > 0 ? Math.round((d.value / total) * 100) : 0;
              return (
                <li key={d.label} className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="flex min-w-0 items-center gap-2 text-[#454552]">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.color }} aria-hidden />
                    <span className="truncate">{d.label}</span>
                  </span>
                  <span className="shrink-0 font-semibold text-[#14141a] tabular-nums">
                    {formatValue(d.value)}
                    <span className="ml-1 text-xs font-normal text-[#6b7280]">({pct}%)</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Focused high-frequency task shortcuts (keep to 2–4 per role). */
export function QuickActionsCard({
  title = "Quick actions",
  actions,
}: {
  title?: string;
  actions: Array<{ label: string; description: string; href: string }>;
}) {
  return (
    <div className={CARD_BASE}>
      <h3 className={CARD_TITLE}>{title}</h3>
      <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {actions.map((a) => (
          <Link
            key={a.href + a.label}
            href={a.href}
            className="group flex min-w-0 items-center justify-between gap-3 rounded-lg border border-[#e6e6eb] bg-[#f8f8fa] px-3.5 py-3 transition-colors hover:border-[#e31b23]/40 hover:bg-[#fdecec]/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e31b23]"
          >
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold leading-5 text-[#14141a] group-hover:text-[#b5121b]">
                {a.label}
              </p>
              <p className="truncate text-xs leading-4 text-[#6b7280]">{a.description}</p>
            </div>
            <LuArrowRight
              className="h-4 w-4 shrink-0 text-[#767684] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#e31b23]"
              aria-hidden
            />
          </Link>
        ))}
      </div>
    </div>
  );
}

/** Linear step tracker for lifecycle-driven roles. Supports optional hrefs and dynamic grid columns. */
export function StepTrackerCard({
  title,
  steps,
}: {
  title: string;
  steps: Array<{ label: string; detail: string; state: "done" | "active" | "upcoming"; href?: string }>;
}) {
  const cols =
    steps.length === 5
      ? "sm:grid-cols-2 lg:grid-cols-5"
      : steps.length === 6
        ? "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
        : "sm:grid-cols-2 lg:grid-cols-4";

  return (
    <div className={CARD_BASE}>
      <h3 className={CARD_TITLE}>{title}</h3>
      <ol className={cn("mt-4 grid grid-cols-1 gap-3", cols)}>
        {steps.map((s, idx) => {
          const cardClass = cn(
            "block h-full min-w-0 rounded-lg border p-3.5 transition-colors",
            s.state === "done"
              ? "border-[#b7e1c8] bg-[#e6f5ec]/60"
              : s.state === "active"
                ? "border-[#f3b6b9] bg-[#fdecec]/60"
                : "border-[#e6e6eb] bg-[#f8f8fa]",
            s.href && "hover:border-[#e31b23]/50 hover:shadow-[0_1px_4px_rgba(20,20,26,0.06)]",
          );
          const content = (
            <>
              <div className="flex items-center gap-2.5">
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                    s.state === "done"
                      ? "bg-[#137a45] text-white"
                      : s.state === "active"
                        ? "bg-[#e31b23] text-white"
                        : "bg-[#e6e6eb] text-[#454552]",
                  )}
                >
                  {s.state === "done" ? "✓" : idx + 1}
                </span>
                <span className="truncate text-[13px] font-semibold text-[#14141a]">{s.label}</span>
              </div>
              <p className="mt-2 text-xs leading-4 text-[#454552]">{s.detail}</p>
            </>
          );
          return (
            <li key={s.label} className="min-w-0">
              {s.href ? (
                <Link href={s.href} className={cardClass}>
                  {content}
                </Link>
              ) : (
                <div className={cardClass}>{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Recent activity / event timeline. */
export function ActivityTimeline({
  title = "Recent activity",
  items,
  emptyText = "No recent activity yet.",
}: {
  title?: string;
  items: Array<{ id: string; title: string; meta: string; badge?: string }>;
  emptyText?: string;
}) {
  return (
    <div className={CARD_BASE}>
      <h3 className={CARD_TITLE}>{title}</h3>
      {items.length === 0 ? (
        <p className="mt-4 text-[13px] leading-5 text-[#6b7280]">{emptyText}</p>
      ) : (
        <ul className="mt-3 divide-y divide-[#eeeef2]">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-1.5 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold leading-5 text-[#14141a] break-words">{item.title}</p>
                <p className="mt-0.5 truncate text-xs leading-4 text-[#6b7280]">{item.meta}</p>
              </div>
              {item.badge ? (
                <span className="w-fit shrink-0 rounded-full border border-[#e6e6eb] bg-[#f6f6f8] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.05em] text-[#454552]">
                  {item.badge}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
