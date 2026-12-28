/** Training attendance: India-time formatting, ground coordinates, and the CSV download. */

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export type AttendanceStatus = "PRESENT" | "LATE" | "ABSENT" | "NOT_YET";

export const STATUS_LABEL: Record<AttendanceStatus, string> = { PRESENT: "Present", LATE: "Late", ABSENT: "Absent", NOT_YET: "Not yet" };

const IST = "Asia/Kolkata";

export const sessionDay = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: IST, weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

export const clock = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: IST, hour: "2-digit", minute: "2-digit", hour12: true }).format(new Date(iso));

export const sessionLabel = (s: { startsAt: string; endsAt: string }) => `${sessionDay(s.startsAt)}, ${clock(s.startsAt)} to ${clock(s.endsAt)}`;

/** The time in India as HH:MM, for a time input. */
export const istTime = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: IST, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

/** Straight-line metres between two points. */
export function metresBetween(a: Point, b: Point): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(h)));
}

/** The date in India as YYYY-MM-DD. */
export const istDay = (at: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: IST, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

export interface Point {
  latitude: number;
  longitude: number;
}

const NUMBER = "(-?\\d{1,3}(?:\\.\\d+)?)";
const PLAIN = new RegExp(`^\\s*\\(?\\s*${NUMBER}\\s*[, ]\\s*${NUMBER}\\s*\\)?\\s*$`);
/** In order of trust: the pin itself, a searched point, then the middle of the map on screen. */
const IN_LINK = [new RegExp(`!3d${NUMBER}!4d${NUMBER}`), new RegExp(`[?&](?:q|query|ll)=${NUMBER}(?:,|%2C)\\+?${NUMBER}`, "i"), new RegExp(`@${NUMBER},${NUMBER}`)];

/**
 * Coordinates from "25.0283, 85.4214" or a full Google Maps link. Short links (maps.app.goo.gl)
 * carry no coordinates, so they give null.
 */
export function parsePoint(text: string): Point | null {
  const found = /^\s*https?:\/\//i.test(text) ? IN_LINK.map((re) => re.exec(text)).find(Boolean) : PLAIN.exec(text);
  if (!found) return null;
  const latitude = Number(found[1]);
  const longitude = Number(found[2]);
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
}

export const formatPoint = (p: Point) => `${p.latitude.toFixed(6)}, ${p.longitude.toFixed(6)}`;

/** One CSV cell. A leading =, +, - or @ is defused so a spreadsheet does not run it as a formula. */
export function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const toCsv = (rows: (string | number)[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
