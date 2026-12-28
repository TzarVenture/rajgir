"use client";

export type GeoReading = {
  latitude?: number;
  longitude?: number;
  accuracyM?: number;
};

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
