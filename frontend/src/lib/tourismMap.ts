/** Web-Mercator maths for the small OpenStreetMap tile map (components/tourism/TourismMap.tsx). */

export const TILE = 256;

export function project(lat: number, lng: number, zoom: number) {
  const scale = TILE * 2 ** zoom;
  const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

/** The largest zoom (10 to 15) at which every pin fits inside the frame with some padding. */
export function fitZoom(pins: { latitude: number; longitude: number }[], width: number, height: number, pad = 36): number {
  for (let z = 15; z > 10; z--) {
    const pts = pins.map((p) => project(p.latitude, p.longitude, z));
    const w = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
    const h = Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y));
    if (w <= width - pad * 2 && h <= height - pad * 2) return z;
  }
  return 10;
}
