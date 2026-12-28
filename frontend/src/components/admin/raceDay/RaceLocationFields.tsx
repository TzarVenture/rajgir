"use client";

import { useState } from "react";
import { LuMapPin, LuSearch } from "react-icons/lu";
import { resolveMapsLinkAction } from "@/app/actions/raceDay";
import { Button, Field, TextInput, Textarea } from "@/components/ui";
import { mapsEmbedUrl, mapsViewUrl, parseCoordinate } from "@/lib/raceVenues";

export type RaceLocationForm = {
  mapsLink: string;
  locationName: string;
  locationDirections: string;
  latitude: string;
  longitude: string;
  radius: string;
};

export const EMPTY_RACE_LOCATION: RaceLocationForm = { mapsLink: "", locationName: "", locationDirections: "", latitude: "", longitude: "", radius: "300" };

/** The point the form currently describes, or null when the coordinates are empty or invalid. */
export function locationPoint(f: RaceLocationForm): { latitude: number; longitude: number } | null {
  const latitude = parseCoordinate(f.latitude, "latitude");
  const longitude = parseCoordinate(f.longitude, "longitude");
  return latitude != null && longitude != null && !(latitude === 0 && longitude === 0) ? { latitude, longitude } : null;
}

/**
 * The race location inside the race category form: paste a Google Maps link, press Fetch, check the pin.
 * Runners of this race get directions to it and check in there on race day.
 */
export function RaceLocationFields({ value, onChange }: { value: RaceLocationForm; onChange: (patch: Partial<RaceLocationForm>) => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const point = locationPoint(value);

  async function fetchLocation() {
    if (!value.mapsLink.trim()) return setNote({ ok: false, text: "Paste the Google Maps link first." });
    setBusy(true);
    setNote(null);
    const res = await resolveMapsLinkAction(value.mapsLink.trim());
    setBusy(false);
    if (!res.success || !res.data) return setNote({ ok: false, text: res.error ?? "Could not read that link." });
    onChange({ latitude: String(res.data.latitude), longitude: String(res.data.longitude) });
    setNote({ ok: true, text: "Location found. Check the pin below is on the start line." });
  }

  return (
    <fieldset className="space-y-3 rounded-btn border border-charcoal-200 bg-surface-soft p-3">
      <legend className="px-1 text-sm font-bold text-charcoal-900">Race location (start point)</legend>
      <p className="text-xs text-charcoal-600">
        Runners of this race get a Google Maps directions button, and on race day they check in here by phone GPS. Each race can start at its own place.
      </p>

      <Field
        htmlFor="ev-maps-link"
        label="Google Maps link"
        hint="In Google Maps, drop a pin on the start line → Share → Copy link, and paste it here. Coordinates like 25.0321, 85.4199 also work."
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <TextInput
            id="ev-maps-link"
            value={value.mapsLink}
            maxLength={2000}
            placeholder="https://maps.app.goo.gl/…"
            onChange={(e) => {
              // A new link replaces the old point; it is read again on Fetch (or on save).
              onChange({ mapsLink: e.target.value, latitude: "", longitude: "" });
              setNote(null);
            }}
          />
          <Button type="button" variant="secondary" icon={LuSearch} loading={busy} onClick={fetchLocation} className="shrink-0 whitespace-nowrap">
            Fetch location
          </Button>
        </div>
      </Field>
      {note ? <p className={`text-xs font-semibold ${note.ok ? "text-[#15803D]" : "text-[#B91C1C]"}`}>{note.text}</p> : null}

      {point ? (
        <div className="overflow-hidden rounded-btn border border-charcoal-200 bg-white">
          <iframe title="Race location preview" src={mapsEmbedUrl(point)} className="h-48 w-full border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
          <a href={mapsViewUrl(point)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 px-3 py-2 text-xs font-semibold text-brand-red hover:underline">
            <LuMapPin className="h-3.5 w-3.5" aria-hidden /> {point.latitude}, {point.longitude}: open in Google Maps
          </a>
        </div>
      ) : value.mapsLink.trim() ? (
        <p className="text-xs text-charcoal-500">Press Fetch location to see the pin (or just save: the location is read from the link).</p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field htmlFor="ev-loc-name" label="Place name shown to runners" hint='e.g. "Rajgir Sports Complex, Gate 2"'>
          <TextInput id="ev-loc-name" value={value.locationName} maxLength={120} onChange={(e) => onChange({ locationName: e.target.value })} />
        </Field>
        <Field htmlFor="ev-radius" label="Check-in radius (metres)" hint="Runners within this distance count as arrived. 300 suits most starts.">
          <TextInput id="ev-radius" type="number" min={50} max={5000} step={10} value={value.radius} onChange={(e) => onChange({ radius: e.target.value })} />
        </Field>
      </div>
      <Field htmlFor="ev-loc-dir" label="Directions for runners (optional)" hint="Gate, landmark, parking.">
        <Textarea id="ev-loc-dir" rows={2} maxLength={500} value={value.locationDirections} onChange={(e) => onChange({ locationDirections: e.target.value })} />
      </Field>

      <details className="text-xs">
        <summary className="cursor-pointer font-semibold text-charcoal-700">Enter coordinates by hand</summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field htmlFor="ev-lat" label="Latitude" hint="-90 to 90">
            <TextInput id="ev-lat" inputMode="decimal" value={value.latitude} onChange={(e) => onChange({ latitude: e.target.value })} placeholder="25.0321" />
          </Field>
          <Field htmlFor="ev-lng" label="Longitude" hint="-180 to 180">
            <TextInput id="ev-lng" inputMode="decimal" value={value.longitude} onChange={(e) => onChange({ longitude: e.target.value })} placeholder="85.4199" />
          </Field>
        </div>
      </details>
    </fieldset>
  );
}
