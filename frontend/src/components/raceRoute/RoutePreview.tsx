/**
 * Static course thumbnail (no JavaScript): OpenStreetMap tiles in an SVG with the route line and the start.
 * Used on the race category card in place of the category photo when the race has a route.
 */

import { TILE, project } from "@/lib/tourismMap";
import type { LatLng } from "@/lib/raceRoute";

const TILE_URL = (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

function fitZoom(path: LatLng[], width: number, height: number, pad: number): number {
  for (let z = 16; z > 9; z--) {
    const pts = path.map(([a, b]) => project(a, b, z));
    const w = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
    const h = Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y));
    if (w <= width - pad * 2 && h <= height - pad * 2) return z;
  }
  return 9;
}

export function RoutePreview({ path, title, width = 400, height = 300, className = "" }: { path: LatLng[]; title: string; width?: number; height?: number; className?: string }) {
  if (path.length < 2) return null;
  const zoom = fitZoom(path, width, height, 28);
  const pts = path.map(([a, b]) => project(a, b, zoom));
  const cx = (Math.min(...pts.map((p) => p.x)) + Math.max(...pts.map((p) => p.x))) / 2;
  const cy = (Math.min(...pts.map((p) => p.y)) + Math.max(...pts.map((p) => p.y))) / 2;
  const ox = cx - width / 2;
  const oy = cy - height / 2;
  const max = 2 ** zoom;
  const tiles: { x: number; y: number }[] = [];
  for (let tx = Math.floor(ox / TILE); tx <= Math.floor((ox + width) / TILE); tx++) {
    for (let ty = Math.floor(oy / TILE); ty <= Math.floor((oy + height) / TILE); ty++) {
      if (ty >= 0 && ty < max) tiles.push({ x: tx, y: ty });
    }
  }
  const d = pts.map((p, i) => `${i ? "L" : "M"}${(p.x - ox).toFixed(1)} ${(p.y - oy).toFixed(1)}`).join(" ");
  const s = pts[0];

  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid slice" role="img" aria-label={title} className={`block h-full w-full bg-[#EAE6DF] ${className}`}>
      <title>{title}</title>
      {tiles.map((t) => (
        <image key={`${t.x}-${t.y}`} href={TILE_URL(zoom, ((t.x % max) + max) % max, t.y)} x={t.x * TILE - ox} y={t.y * TILE - oy} width={TILE} height={TILE} preserveAspectRatio="none" />
      ))}
      <path d={d} fill="none" stroke="#fff" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" opacity="0.9" />
      <path d={d} fill="none" stroke="#1F2937" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={s.x - ox} cy={s.y - oy} r="7" fill="#15803D" stroke="#fff" strokeWidth="2.5" />
    </svg>
  );
}
