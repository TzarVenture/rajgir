"use client";

import { useState } from "react";
import { LuClock, LuExternalLink, LuLocateFixed, LuMapPin, LuNavigation } from "react-icons/lu";
import type { ApiCommunityGround, ApiCommunityGroundInput } from "@/lib/api";
import { Field, field, secondary } from "@/components/community/ui";
import { precisePosition } from "@/components/dashboard/volunteer/geo";
import { TourismMap } from "@/components/tourism/TourismMap";
import { formatPoint, metresBetween, parsePoint } from "@/lib/attendance";

/**
 * The ground: the one place where a community runs (training ground, park, track).
 * The owner (team captain, school or company) and group admins enter it; everyone who can see the
 * community sees it. The server enforces the same limits.
 */

export const GROUND_LIMITS = { name: 80, area: 120, mapUrl: 500, schedule: 80, meetingNote: 200 } as const;
/** Same rule as the API: an https Google Maps link (google.<tld>/maps, maps.google.<tld>, maps.app.goo.gl, goo.gl/maps). */
const GOOGLE_MAPS_URL = /^https:\/\/(?:(?:www\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?\/maps|maps\.google\.[a-z]{2,3}(?:\.[a-z]{2})?\/|maps\.app\.goo\.gl\/|goo\.gl\/maps\/)[^\s]*$/i;

/** The form's values: plain strings, blank when not given. */
export interface GroundDraft {
  name: string;
  area: string;
  mapUrl: string;
  schedule: string;
  meetingNote: string;
  /** "latitude, longitude", or blank. */
  point: string;
  /** Metres. */
  radius: string;
}

export const emptyGround = (): GroundDraft => ({ name: "", area: "", mapUrl: "", schedule: "", meetingNote: "", point: "", radius: "150" });

export const toDraft = (g: ApiCommunityGround | null): GroundDraft =>
  g
    ? {
        name: g.name,
        area: g.area ?? "",
        mapUrl: g.mapUrl ?? "",
        schedule: g.schedule ?? "",
        meetingNote: g.meetingNote ?? "",
        point: g.latitude != null && g.longitude != null ? formatPoint({ latitude: g.latitude, longitude: g.longitude }) : "",
        radius: String(g.radiusM ?? 150),
      }
    : emptyGround();

/** What the API receives: trimmed, blanks as null. */
export const fromDraft = (d: GroundDraft): ApiCommunityGroundInput => ({
  name: d.name.trim(),
  area: d.area.trim() || null,
  mapUrl: d.mapUrl.trim() || null,
  schedule: d.schedule.trim() || null,
  meetingNote: d.meetingNote.trim() || null,
  latitude: parsePoint(d.point)?.latitude ?? null,
  longitude: parsePoint(d.point)?.longitude ?? null,
  radiusM: Number(d.radius) || 150,
});

/** Whether two drafts would save the same ground. */
export const sameGround = (a: GroundDraft, b: GroundDraft) => JSON.stringify(fromDraft(a)) === JSON.stringify(fromDraft(b));

/** Client-side check with the server's rules, so mistakes show before a round trip. */
export function groundError(d: GroundDraft): string | null {
  const name = d.name.trim();
  if (name.length < 2 || name.length > GROUND_LIMITS.name) return `Enter the ground name (2 to ${GROUND_LIMITS.name} characters).`;
  if (d.area.trim().length > GROUND_LIMITS.area) return `Area or landmark can be at most ${GROUND_LIMITS.area} characters.`;
  if (d.schedule.trim().length > GROUND_LIMITS.schedule) return `Run days and time can be at most ${GROUND_LIMITS.schedule} characters.`;
  if (d.meetingNote.trim().length > GROUND_LIMITS.meetingNote) return `The meeting point note can be at most ${GROUND_LIMITS.meetingNote} characters.`;
  const url = d.mapUrl.trim();
  if (url && (url.length > GROUND_LIMITS.mapUrl || !GOOGLE_MAPS_URL.test(url))) return "Paste a Google Maps link (starts with https://maps.app.goo.gl/ or https://www.google.com/maps).";
  if (d.point.trim() && !parsePoint(d.point)) return "Enter the location as latitude, longitude (for example 25.0283, 85.4214). Short map links do not contain it.";
  const radius = Number(d.radius);
  if (!Number.isInteger(radius) || radius < 50 || radius > 1000) return "The check-in radius must be 50 to 1000 m.";
  return null;
}

/** The point members must be at to mark attendance: taken from the device, or pasted. */
function LocationFields({ value, onChange, disabled }: { value: GroundDraft; onChange: (v: GroundDraft) => void; disabled?: boolean }) {
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const point = parsePoint(value.point);
  // Short links carry no coordinates, so only full links can be compared.
  const linked = parsePoint(value.mapUrl);
  const apart = point && linked ? metresBetween(point, linked) : 0;

  async function fillFromDevice() {
    setLocating(true);
    setNote(null);
    const pos = await precisePosition();
    setLocating(false);
    if ("error" in pos) return setNote(pos.error);
    onChange({ ...value, point: formatPoint(pos) });
    setNote(`Accurate to about ${Math.round(pos.accuracy)} m.${pos.accuracy > 50 ? " Check the pin on the map, or try again in the open." : ""}`);
  }

  return (
    <fieldset className="space-y-3 md:col-span-2">
      <legend className="text-[13px] font-medium text-[var(--rd-text)]">Location for attendance (optional)</legend>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void fillFromDevice()} disabled={disabled || locating} className={secondary}>
          <LuLocateFixed className="h-4 w-4" aria-hidden /> {locating ? "Finding you..." : "Use my current location"}
        </button>
        {value.point ? (
          <button type="button" onClick={() => onChange({ ...value, point: "" })} disabled={disabled} className={secondary}>
            Remove location
          </button>
        ) : null}
      </div>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_160px]">
        <Field label="Coordinates" hint="Stand at the ground and use the button above, or paste coordinates or a full Google Maps link.">
          <input
            value={value.point}
            // A pasted link is turned into plain coordinates straight away.
            onChange={(e) => {
              const found = /^\s*https?:/i.test(e.target.value) ? parsePoint(e.target.value) : null;
              setNote(null);
              onChange({ ...value, point: found ? formatPoint(found) : e.target.value });
            }}
            disabled={disabled}
            placeholder="25.0283, 85.4214"
            className={field}
          />
        </Field>
        <Field label="Radius (m)" hint="50 to 1000">
          <input type="number" min={50} max={1000} step={10} value={value.radius} onChange={(e) => onChange({ ...value, radius: e.target.value })} disabled={disabled} className={field} />
        </Field>
      </div>
      {note ? <p role="status" className="text-[12px] text-[var(--rd-mute)]">{note}</p> : null}
      {apart > 500 ? (
        <p role="alert" className="rounded-lg bg-[#FFF7E0] px-3 py-2 text-[13px] leading-5 text-[#7A5B00]">
          Your Google Maps link points {apart >= 1000 ? `${(apart / 1000).toFixed(1)} km` : `${apart} m`} away from these coordinates. Members get directions to the coordinates and check in there. Fix whichever is wrong.
        </p>
      ) : null}
      {point ? <TourismMap pins={[{ id: "ground", ...point, label: value.name || "Training ground" }]} zoom={17} height={280} legend={false} title="The training ground on a map" /> : null}
    </fieldset>
  );
}

/** The ground's fields: name, area, run days and time, map link, meeting point. */
export function GroundFields({ value, onChange, disabled }: { value: GroundDraft; onChange: (v: GroundDraft) => void; disabled?: boolean }) {
  const set = (k: keyof GroundDraft) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [k]: e.target.value });
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Field label="Ground or venue name" count={value.name.length} max={GROUND_LIMITS.name}>
        <input value={value.name} onChange={set("name")} required minLength={2} maxLength={GROUND_LIMITS.name} disabled={disabled} placeholder="e.g. Rajgir Sports Complex" className={field} />
      </Field>
      <Field label="Area or landmark (optional)" count={value.area.length} max={GROUND_LIMITS.area}>
        <input value={value.area} onChange={set("area")} maxLength={GROUND_LIMITS.area} disabled={disabled} placeholder="e.g. Near Venu Van gate" className={field} />
      </Field>
      <Field label="Run days and time (optional)" count={value.schedule.length} max={GROUND_LIMITS.schedule}>
        <input value={value.schedule} onChange={set("schedule")} maxLength={GROUND_LIMITS.schedule} disabled={disabled} placeholder="e.g. Sun 6:00 AM, Wed 6:30 AM" className={field} />
      </Field>
      <Field label="Google Maps link (optional)" hint="In Google Maps: Share → Copy link.">
        <input
          type="url"
          inputMode="url"
          value={value.mapUrl}
          onChange={set("mapUrl")}
          maxLength={GROUND_LIMITS.mapUrl}
          disabled={disabled}
          placeholder="https://maps.app.goo.gl/..."
          className={field}
        />
      </Field>
      <Field label="Meeting point (optional)" count={value.meetingNote.length} max={GROUND_LIMITS.meetingNote} className="md:col-span-2">
        <input value={value.meetingNote} onChange={set("meetingNote")} maxLength={GROUND_LIMITS.meetingNote} disabled={disabled} placeholder="e.g. Main gate, next to the parking" className={field} />
      </Field>
      <LocationFields value={value} onChange={onChange} disabled={disabled} />
    </div>
  );
}

/** Read-only card for the community page: name, area, run times, meeting point, directions. */
export function GroundCard({ ground: g }: { ground: ApiCommunityGround }) {
  // The point members check in at comes first, so directions never lead somewhere check-in refuses.
  const directions = g.latitude != null && g.longitude != null ? `https://www.google.com/maps/search/?api=1&query=${g.latitude},${g.longitude}` : g.mapUrl;
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-[14px] font-semibold text-[var(--rd-ink)]">
          <LuMapPin className="h-4 w-4 shrink-0 text-[var(--rd-accent)]" aria-hidden />
          <span className="break-words">{g.name}</span>
        </p>
        {g.area ? <p className="mt-0.5 break-words pl-[22px] text-[13px] text-[var(--rd-text)]">{g.area}</p> : null}
        {g.schedule ? (
          <p className="mt-2 flex items-center gap-1.5 text-[13px] text-[var(--rd-text)]">
            <LuClock className="h-4 w-4 shrink-0 text-[var(--rd-mute)]" aria-hidden />
            <span className="break-words">{g.schedule}</span>
          </p>
        ) : null}
        {g.meetingNote ? (
          <p className="mt-2 flex items-start gap-1.5 text-[13px] text-[var(--rd-text)]">
            <LuNavigation className="mt-0.5 h-4 w-4 shrink-0 text-[var(--rd-mute)]" aria-hidden />
            <span className="break-words">{g.meetingNote}</span>
          </p>
        ) : null}
      </div>
      {directions ? (
        <a href={directions} target="_blank" rel="noopener noreferrer nofollow" className={`${secondary} shrink-0`}>
          <LuExternalLink className="h-4 w-4" aria-hidden /> Get directions
        </a>
      ) : null}
    </div>
  );
}
