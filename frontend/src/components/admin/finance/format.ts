/**
 * Number formats and chart colours for the admin finance pages.
 *
 * Colours are the validated categorical palette (fixed slot order, CVD-checked), assigned to each
 * entity permanently so a filter that hides one series never repaints the others. Status colours
 * are reserved for payment status and always appear next to a text label.
 */

/** "₹1,23,456" (Indian digit grouping, no decimals unless asked). */
export function inr(n: number, fractionDigits = 0): string {
  return `₹${n.toLocaleString("en-IN", { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits })}`;
}

/** Compact rupees for axes and tight spaces, in Indian units: ₹950, ₹12.5K, ₹4.2L, ₹1.3Cr. */
export function inrCompact(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  const fmt = (v: number, unit: string) => `${sign}₹${Number(v.toFixed(v >= 100 ? 0 : 1)).toLocaleString("en-IN")}${unit}`;
  if (abs >= 1e7) return fmt(abs / 1e7, "Cr");
  if (abs >= 1e5) return fmt(abs / 1e5, "L");
  if (abs >= 1e3) return fmt(abs / 1e3, "K");
  return `${sign}₹${abs.toLocaleString("en-IN")}`;
}

/** Plain counts for axes: 950, 12.5K, 4.2L. */
export function countCompact(n: number): string {
  if (n >= 1e5) return `${Number((n / 1e5).toFixed(1))}L`;
  if (n >= 1e4) return `${Number((n / 1e3).toFixed(1))}K`;
  return n.toLocaleString("en-IN");
}

export const SERIES = {
  blue: "#257de0",
  orange: "#f47230",
  aqua: "#00b894",
  yellow: "#f2a600",
  magenta: "#ee7fac",
  green: "#008a17",
  violet: "#6a4ce2",
  red: "#ec4647",
  other: "#8a8a96",
} as const;

export const STATUS_COLORS: Record<string, string> = {
  CAPTURED: "#0aac23",
  PENDING: "#fbb315",
  REFUNDED: "#dc3c3d",
};

export const SOURCE_COLORS: Record<string, string> = {
  RACE_ENTRIES: SERIES.blue,
  EXPO_STALLS: SERIES.orange,
  TOURISM: SERIES.aqua,
  SPONSORSHIPS: SERIES.violet,
};

/** Fixed colour per payment method (as labelled by the API); unknown methods share "other" grey. */
const METHOD_COLORS: Record<string, string> = {
  UPI: SERIES.blue,
  Card: SERIES.orange,
  Netbanking: SERIES.aqua,
  Wallet: SERIES.yellow,
  Manual: SERIES.magenta,
  "Bank transfer": SERIES.green,
  Cash: SERIES.violet,
  Cheque: SERIES.red,
};
export const methodColor = (label: string) => METHOD_COLORS[label] ?? SERIES.other;

/** "1 payment", "3 payments" (Indian digit grouping). */
export const plural = (n: number, word: string, many = `${word}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? word : many}`;

export const statusLabel = (status: string) => status.charAt(0) + status.slice(1).toLowerCase();

/** Rounded axis maximum and step (1 / 2 / 2.5 / 5 × 10ⁿ) for about four gridlines. */
export function niceScale(max: number, integer: boolean): { top: number; step: number } {
  if (max <= 0) return { top: integer ? 4 : 1000, step: integer ? 1 : 250 };
  const raw = max / 4;
  const exp = 10 ** Math.floor(Math.log10(raw));
  const f = raw / exp;
  let step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp;
  if (integer) step = Math.max(1, Math.ceil(step));
  return { top: Math.ceil(max / step) * step, step };
}
