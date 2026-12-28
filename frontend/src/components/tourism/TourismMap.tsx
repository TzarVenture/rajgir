/**
 * A small, dependency-free map: OpenStreetMap tiles drawn in an SVG with pins. Works in server and client
 * components (no hooks). The SVG scales to its container. Pins with an href are links (keyboard focusable).
 *
 * Tile use follows the OpenStreetMap tile policy for light traffic: the attribution is always shown. If traffic
 * grows, point TILE_URL at a commercial tile provider.
 */

import { TILE, fitZoom, project } from "@/lib/tourismMap";

export interface MapPin {
  id: string;
  latitude: number;
  longitude: number;
  label: string;
  href?: string;
  /** The start line is drawn differently. */
  kind?: "start" | "place";
}

const TILE_URL = (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

export function TourismMap({
  pins,
  width = 720,
  height = 360,
  title = "Map of stays and the start line",
  className = "",
  zoom: fixedZoom,
  legend = true,
}: {
  pins: MapPin[];
  width?: number;
  height?: number;
  title?: string;
  className?: string;
  zoom?: number;
  /** The stays-and-start-line key; off where the map shows something else. */
  legend?: boolean;
}) {
  if (!pins.length) return null;
  const zoom = fixedZoom ?? (pins.length === 1 ? 14 : fitZoom(pins, width, height));
  const pts = pins.map((p) => ({ pin: p, ...project(p.latitude, p.longitude, zoom) }));
  const cx = (Math.min(...pts.map((p) => p.x)) + Math.max(...pts.map((p) => p.x))) / 2;
  const cy = (Math.min(...pts.map((p) => p.y)) + Math.max(...pts.map((p) => p.y))) / 2;
  const ox = cx - width / 2;
  const oy = cy - height / 2;
  const tiles: { x: number; y: number }[] = [];
  const max = 2 ** zoom;
  for (let tx = Math.floor(ox / TILE); tx <= Math.floor((ox + width) / TILE); tx++) {
    for (let ty = Math.floor(oy / TILE); ty <= Math.floor((oy + height) / TILE); ty++) {
      if (ty >= 0 && ty < max) tiles.push({ x: tx, y: ty });
    }
  }
  // Places first, the start line on top.
  const ordered = [...pts].sort((a, b) => Number(a.pin.kind === "start") - Number(b.pin.kind === "start"));

  return (
    <figure className={`overflow-hidden rounded-card border border-charcoal-200 bg-[#EAE6DF] ${className}`}>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label={title} className="block h-auto w-full">
        <title>{title}</title>
        {tiles.map((t) => (
          <image
            key={`${t.x}-${t.y}`}
            href={TILE_URL(zoom, ((t.x % max) + max) % max, t.y)}
            x={t.x * TILE - ox}
            y={t.y * TILE - oy}
            width={TILE}
            height={TILE}
            preserveAspectRatio="none"
          />
        ))}
        {ordered.map(({ pin, x, y }) => {
          const px = x - ox;
          const py = y - oy;
          const start = pin.kind === "start";
          const marker = (
            <g transform={`translate(${px} ${py})`}>
              <title>{pin.label}</title>
              {start ? (
                <>
                  <circle r="11" fill="#111827" stroke="#fff" strokeWidth="3" />
                  <path d="M-4 -5 L5 0 L-4 5 Z" fill="#fff" />
                </>
              ) : (
                <>
                  <path d="M0 0 C-9 -12 -10 -16 -10 -20 A10 10 0 1 1 10 -20 C10 -16 9 -12 0 0 Z" fill="#C8102E" stroke="#fff" strokeWidth="2" />
                  <circle cy="-20" r="3.5" fill="#fff" />
                </>
              )}
            </g>
          );
          return pin.href ? (
            <a key={pin.id} href={pin.href} aria-label={pin.label} className="cursor-pointer focus:outline-none [&:focus_path]:stroke-[#111827]">
              {marker}
            </a>
          ) : (
            <g key={pin.id}>{marker}</g>
          );
        })}
      </svg>
      <figcaption className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-1.5 text-[11px] text-charcoal-500">
        <span className={legend ? "flex items-center gap-3" : "hidden"}>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#111827]" aria-hidden /> Start / finish (approximate)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-brand-red" aria-hidden /> Stays and partners
          </span>
        </span>
        <span>
          ©{" "}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline">
            OpenStreetMap
          </a>{" "}
          contributors
        </span>
      </figcaption>
    </figure>
  );
}
