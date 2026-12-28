"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { runnerCheckInAction } from "@/app/actions/raceDay";
import { Panel, PortalButton, PortalNotice, StatusBadge } from "@/components/portal/primitives";
import { PortalIcon } from "@/components/icons/portal/PortalIcon";
import type { ApiRaceDayRace } from "@/lib/api";
import { formatIstTime, formatMetres, mapsEmbedUrl } from "@/lib/raceVenues";

type Outcome = { tone: "ok" | "warn" | "err" | "info"; title: string; text: string } | null;

/** The phone's position, once, as accurately as it can (fresh, not cached). */
function currentPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 }),
  );
}

function locationError(err: unknown): Outcome {
  const code = typeof err === "object" && err && "code" in err ? (err as GeolocationPositionError).code : 0;
  if (code === 1) {
    return {
      tone: "err",
      title: "Location permission is off",
      text: "Allow location for this site in your browser settings (tap the lock icon next to the address), then try again. Or show your bib to a volunteer at the venue.",
    };
  }
  if (code === 3) return { tone: "warn", title: "Finding your location took too long", text: "Step into the open, away from buildings, and try again." };
  return { tone: "warn", title: "Your phone could not find your location", text: "Turn on location (GPS) and try again, or show your bib to a volunteer at the venue." };
}

function RaceCard({ race }: { race: ApiRaceDayRace }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const { location, window: checkWindow, arrival } = race;
  const placeName = location?.name?.trim() || `the ${race.category.distance} start`;

  async function checkIn() {
    setOutcome(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setOutcome({ tone: "err", title: "This browser cannot share your location", text: "Open this page in Chrome or Safari on your phone, or show your bib to a volunteer at the venue." });
      return;
    }
    if (!globalThis.isSecureContext) {
      setOutcome({ tone: "err", title: "Location needs a secure connection", text: "Open the site with https:// and try again." });
      return;
    }
    setBusy(true);
    let position: GeolocationPosition;
    try {
      position = await currentPosition();
    } catch (err) {
      setBusy(false);
      setOutcome(locationError(err));
      return;
    }
    const res = await runnerCheckInAction({
      registrationId: race.registrationId,
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracyM: Number.isFinite(position.coords.accuracy) ? Math.round(position.coords.accuracy) : undefined,
    });
    setBusy(false);
    if (!res.success || !res.data) {
      setOutcome({ tone: "err", title: "Check-in did not go through", text: res.error ?? "Please try again in a moment." });
      return;
    }
    const r = res.data;
    if (r.status === "ARRIVED" || r.status === "ALREADY") {
      setOutcome({ tone: "ok", title: "You're checked in", text: "Your arrival is recorded. Head to your start pen and have a great race!" });
      router.refresh();
    } else if (r.status === "TOO_FAR") {
      setOutcome({
        tone: "warn",
        title: `You're about ${formatMetres(r.distanceM)} from the race start`,
        text: `Check-in works within ${formatMetres(r.radiusM)} of ${placeName}. Use the Google Maps button to get there, then try again.`,
      });
    } else {
      setOutcome({
        tone: "warn",
        title: "Your location is not precise enough",
        text: `Your phone is only sure of your position to within ${formatMetres(r.accuracyM)}. Turn on precise location, step into the open and try again.`,
      });
    }
  }

  return (
    <Panel
      title={`${race.category.distance} · ${race.category.title}`}
      action={
        arrival ? (
          <StatusBadge tone="ok">Arrived</StatusBadge>
        ) : checkWindow.state === "OPEN" ? (
          <StatusBadge tone="info">Check-in open</StatusBadge>
        ) : checkWindow.state === "CLOSED" ? (
          <StatusBadge tone="neutral">Check-in closed</StatusBadge>
        ) : (
          <StatusBadge tone="neutral">Opens {formatIstTime(checkWindow.opensAt)}</StatusBadge>
        )
      }
    >
      <div className="space-y-4">
        <p className="text-sm">
          Registration <strong>{race.registrationNumber}</strong>
          {race.bibNumber ? (
            <>
              {" "}
              · Bib <strong>{race.bibNumber}</strong>
            </>
          ) : null}{" "}
          · Start {race.category.startTime}
        </p>

        {location ? (
          <div className="overflow-hidden rounded-xl border border-charcoal-200">
            <iframe title={`Map of ${placeName}`} src={mapsEmbedUrl(location)} className="h-48 w-full border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
            <div className="space-y-2 p-3 text-sm">
              <p className="flex items-start gap-2 font-semibold">
                <PortalIcon name="pin" size={16} />
                <span>{location.name?.trim() || `${race.category.distance} race start`}</span>
              </p>
              {location.directions ? <p className="opacity-80">{location.directions}</p> : null}
              <a href={location.mapsUrl} target="_blank" rel="noopener noreferrer" className="pt-btn pt-btn--primary pt-btn--sm">
                <PortalIcon name="arrow" size={16} /> Get directions in Google Maps
              </a>
            </div>
          </div>
        ) : (
          <PortalNotice tone="info" title="Race location coming soon">
            The organisers have not published the start location for the {race.category.distance} yet. Check back closer to race day.
          </PortalNotice>
        )}

        {arrival ? (
          <PortalNotice tone="ok" title="You're checked in">
            Arrived {formatIstTime(arrival.arrivedAt)}
            {arrival.method === "STAFF" ? ", marked by the organisers." : arrival.distanceM != null ? `, ${formatMetres(arrival.distanceM)} from the check-in point.` : "."}
          </PortalNotice>
        ) : location && checkWindow.state === "OPEN" ? (
          <div className="space-y-2">
            <PortalButton variant="primary" icon="check" onClick={checkIn} disabled={busy} aria-busy={busy}>
              {busy ? "Finding your location…" : "I've reached the start: check me in"}
            </PortalButton>
            <p className="text-xs opacity-75">
              Your phone shares its location once, only when you press the button, to confirm you are within {formatMetres(location.checkInRadiusM)} of the check-in point.
            </p>
          </div>
        ) : location && checkWindow.state === "NOT_YET_OPEN" ? (
          <p className="text-sm opacity-80">
            Check-in opens on race morning at {formatIstTime(checkWindow.opensAt)} (3 hours before your start) and closes at {formatIstTime(checkWindow.closesAt)}. Come back to this page
            when you reach the venue.
          </p>
        ) : location ? (
          <PortalNotice tone="warn" title="Check-in has closed">
            Check-in for this race closed at {formatIstTime(checkWindow.closesAt)}. Please see the organisers at the venue.
          </PortalNotice>
        ) : null}

        {outcome ? (
          <PortalNotice tone={outcome.tone} title={outcome.title}>
            {outcome.text}
          </PortalNotice>
        ) : null}
      </div>
    </Panel>
  );
}

/** One card per paid race: where it starts (map + Google Maps directions) and the GPS check-in on race day. */
export function RaceDayCheckIn({ races }: { races: ApiRaceDayRace[] }) {
  return (
    <div className="space-y-5">
      {races.map((r) => (
        <RaceCard key={r.registrationId} race={r} />
      ))}
    </div>
  );
}
