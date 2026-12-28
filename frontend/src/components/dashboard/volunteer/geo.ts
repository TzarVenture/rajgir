"use client";

/** Good enough to stop waiting. */
const SHARP_M = 30;
/** How long to let the device improve its fix. */
const SETTLE_MS = 10_000;

export type GeoReading = {
  latitude?: number;
  longitude?: number;
  accuracyM?: number;
};

/**
 * A fresh, accurate position for attendance and for pinning a ground. A device's first fix is often its
 * roughest, so this watches for a few seconds and keeps the best one. Unlike currentPosition it never
 * uses a cached fix and says why it failed.
 */
export function precisePosition(): Promise<{ latitude: number; longitude: number; accuracy: number } | { error: string }> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve({ error: "This device cannot share its location." });
    let best: GeolocationCoordinates | null = null;
    let denied = false;
    const finish = () => {
      clearTimeout(timer);
      navigator.geolocation.clearWatch(watch);
      if (best) return resolve({ latitude: best.latitude, longitude: best.longitude, accuracy: best.accuracy });
      resolve({
        error: denied
          ? "Location is blocked. Allow location for this site in your browser settings, then try again."
          : "Your location could not be read. Turn on GPS, step into the open and try again.",
      });
    };
    // A first fix can take longer than the settling time, so wait longer while there is none at all.
    let timer = setTimeout(() => {
      if (best) finish();
      else timer = setTimeout(finish, SETTLE_MS);
    }, SETTLE_MS);
    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        if (!best || pos.coords.accuracy < best.accuracy) best = pos.coords;
        if (best.accuracy <= SHARP_M) finish();
      },
      (e) => {
        if (e.code !== e.PERMISSION_DENIED) return;
        denied = true;
        finish();
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 }
    );
  });
}

/** Best-effort device location (8 s max). Resolves to {} when denied or unavailable. */
export function currentPosition(): Promise<GeoReading> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve({});
    const timer = setTimeout(() => resolve({}), 8000);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timer);
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyM: Math.round(pos.coords.accuracy),
        });
      },
      () => {
        clearTimeout(timer);
        resolve({});
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 15_000 }
    );
  });
}

/**
 * Watches the phone's GPS while the page stays open. Used by optional auto check-in so
 * volunteers are marked present automatically as soon as they enter their station radius.
 */
export function watchGeoPosition(
  onUpdate: (pos: Required<Pick<GeoReading, "latitude" | "longitude">> & { accuracyM: number }) => void,
  onError?: (message: string) => void
): () => void {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    onError?.("GPS is not supported on this device.");
    return () => {};
  }
  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      onUpdate({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyM: Math.round(pos.coords.accuracy),
      });
    },
    (err) => {
      onError?.(err.code === 1 ? "Location permission denied. Allow location access in your browser." : "Waiting for GPS signal…");
    },
    { enableHighAccuracy: true, timeout: 10_000, maximumAge: 5_000 }
  );
  return () => navigator.geolocation.clearWatch(watchId);
}
