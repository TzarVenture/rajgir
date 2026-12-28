"use client";

/** Good enough to stop waiting. */
const SHARP_M = 30;
/** How long to let the device improve its fix. */
const SETTLE_MS = 10_000;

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

/** Best-effort device location (5 s max). Resolves to {} when denied or unavailable. */
export function currentPosition(): Promise<{ latitude?: number; longitude?: number }> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve({});
    const timer = setTimeout(() => resolve({}), 5000);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timer);
        resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      },
      () => {
        clearTimeout(timer);
        resolve({});
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 60_000 }
    );
  });
}
