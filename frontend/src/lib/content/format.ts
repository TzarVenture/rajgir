/** Race and media formatting shared by the admin console and the public pages. */

/**
 * "1:42:10", "42:10" or "6130" (seconds) -> seconds. Empty -> null. Anything else (or a day or more) -> NaN.
 * Same rules as the API's parseRaceTime.
 */
export function parseRaceTime(value: string | null | undefined): number | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  if (/^\d{1,5}$/.test(v)) return Number(v) < 86_400 ? Number(v) : Number.NaN;
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,]\d+)?$/.exec(v);
  if (!m) return Number.NaN;
  const h = m[1] ? Number(m[1]) : 0;
  const min = Number(m[2]);
  const sec = Number(m[3]);
  if (sec > 59 || (m[1] && min > 59)) return Number.NaN;
  const total = h * 3600 + min * 60 + sec;
  return total < 86_400 ? total : Number.NaN;
}

/** Seconds -> "h:mm:ss". */
export function formatRaceTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "";
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
}

export const RESULT_STATUS_LABEL: Record<string, string> = {
  FINISHED: "Finished",
  DNF: "Did not finish",
  DNS: "Did not start",
  DSQ: "Disqualified",
};

/** "21K" -> "21k" for web addresses; the API matches the distance case-insensitively. */
export const distanceSlug = (distance: string) => distance.trim().toLowerCase();

/** Press-release body: plain text, blank line between paragraphs. */
export const paragraphs = (body: string) =>
  body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
