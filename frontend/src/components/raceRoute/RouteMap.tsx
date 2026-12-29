"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { LuExpand, LuLayers, LuPause, LuPlay, LuShrink } from "react-icons/lu";
import { POINT_META, haversine, kmMarkers, pathLength, pointAt, type ApiRoutePoint, type LatLng } from "@/lib/raceRoute";

/**
 * Interactive course map (Leaflet + OpenStreetMap tiles): the route line with km labels, start / finish, water,
 * medical and other points, a map style switch, full screen, and a runner dot that travels the course.
 * Used on the website (Route Map section) and in the admin route editor (click the map to place a point).
 *
 * Tiles: OpenStreetMap's own tiles are fine for light traffic (their policy requires the attribution, which is
 * always shown). If race-week traffic grows, point STYLES at a commercial tile provider.
 */

export const MAP_STYLES = {
  street: {
    label: "Street",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  },
  light: {
    label: "Light",
    url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    maxZoom: 19,
  },
  satellite: {
    label: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics",
    maxZoom: 18,
  },
} as const;
export type MapStyleKey = keyof typeof MAP_STYLES;

/** Seconds the runner dot takes for the whole course (independent of distance, so short races don't crawl). */
const RUN_SECONDS = 24;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function pinHtml(color: string, glyph: string, selected = false) {
  const size = selected ? 30 : 24;
  return `<span style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:9999px;background:${color};color:#fff;font:700 ${selected ? 14 : 12}px/1 system-ui,sans-serif;border:2px solid #fff;box-shadow:0 1px 4px rgba(15,23,42,.45)${selected ? ",0 0 0 3px rgba(227,27,35,.45)" : ""}">${esc(glyph)}</span>`;
}

export interface RouteMapProps {
  path: LatLng[];
  points?: ApiRoutePoint[];
  /** Accessible name of the map region. */
  label: string;
  className?: string;
  /** Show the runner dot (with a play / pause button). Off in the editor. */
  runner?: boolean;
  /** Editor: clicking the map reports the spot. */
  onMapClick?: (lat: number, lng: number) => void;
  selectedPointId?: string | null;
  onPointClick?: (id: string) => void;
}

export function RouteMap({ path, points = [], label, className = "", runner = true, onMapClick, selectedPointId, onPointClick }: RouteMapProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const LRef = useRef<typeof Leaflet | null>(null);
  const tileRef = useRef<Leaflet.TileLayer | null>(null);
  const routeLayer = useRef<Leaflet.LayerGroup | null>(null);
  const runnerRef = useRef<Leaflet.Marker | null>(null);
  const runnerFacingRef = useRef<1 | -1>(1);
  const clickRef = useRef(onMapClick);
  const pointClickRef = useRef(onPointClick);
  const [ready, setReady] = useState(false);
  const [style, setStyle] = useState<MapStyleKey>("street");
  const [styleOpen, setStyleOpen] = useState(false);
  const [full, setFull] = useState(false);
  const [playing, setPlaying] = useState(runner);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    clickRef.current = onMapClick;
    pointClickRef.current = onPointClick;
  });

  // Create the map once (Leaflet needs `window`, so it is loaded in the browser only).
  useEffect(() => {
    let cancelled = false;
    let map: Leaflet.Map | null = null;
    void import("leaflet").then((mod) => {
      if (cancelled || !mapEl.current) return;
      const L = (mod as unknown as { default?: typeof Leaflet }).default ?? (mod as unknown as typeof Leaflet);
      LRef.current = L;
      map = L.map(mapEl.current, { zoomControl: true, scrollWheelZoom: false, attributionControl: true });
      map.attributionControl.setPrefix(false);
      // Wheel zoom only after the visitor interacts with the map, so scrolling the page never gets trapped.
      map.on("click", (e: Leaflet.LeafletMouseEvent) => {
        map?.scrollWheelZoom.enable();
        clickRef.current?.(e.latlng.lat, e.latlng.lng);
      });
      map.on("mouseout", () => map?.scrollWheelZoom.disable());
      routeLayer.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      setReady(true);
    });
    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
      routeLayer.current = null;
      tileRef.current = null;
      runnerRef.current = null;
    };
  }, []);

  // Base map style.
  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    tileRef.current?.remove();
    const s = MAP_STYLES[style];
    tileRef.current = L.tileLayer(s.url, { attribution: s.attribution, maxZoom: s.maxZoom, subdomains: "abcd", crossOrigin: true }).addTo(map);
  }, [ready, style]);

  // Route, km labels, start / finish and points.
  const pathKey = path.length ? `${path.length}:${path[0].join(",")}:${path[path.length - 1].join(",")}` : "";
  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    const layer = routeLayer.current;
    if (!ready || !L || !map || !layer) return;
    layer.clearLayers();
    runnerRef.current = null;
    if (path.length < 2) {
      map.setView([25.0266, 85.4209], 13);
      return;
    }
    const latlngs = path.map(([a, b]) => L.latLng(a, b));
    L.polyline(latlngs, { color: "#FFFFFF", weight: 11, opacity: 0.92, lineJoin: "round", lineCap: "round", interactive: false }).addTo(layer);
    L.polyline(latlngs, { color: "#2D3748", weight: 7.5, opacity: 0.96, lineJoin: "round", lineCap: "round", interactive: false }).addTo(layer);
    L.polyline(latlngs, { color: "#FFFFFF", weight: 1.6, opacity: 0.92, dashArray: "6 8", lineJoin: "round", interactive: false }).addTo(layer);

    for (const m of kmMarkers(path)) {
      L.marker(m.at, {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: "",
          // A small dot on the line at the exact km, with the label beside it (so water / medical pins at the same
          // spot stay visible).
          html: `<span style="position:relative;display:block;width:0;height:0"><span style="position:absolute;left:-4px;top:-4px;width:8px;height:8px;border-radius:9999px;background:#14532D;border:2px solid #fff;box-sizing:content-box;margin:-2px 0 0 -2px"></span><span style="position:absolute;left:12px;top:-10px;white-space:nowrap;border-radius:9999px;background:#14532D;color:#fff;font:700 11px/1 system-ui,sans-serif;padding:4px 7px;box-shadow:0 1px 3px rgba(0,0,0,.35)">${m.km} km</span></span>`,
          iconSize: [0, 0],
        }),
      }).addTo(layer);
    }

    const start = path[0];
    const finish = path[path.length - 1];
    const sameSpot = haversine(start, finish) < 300;
    const flag = (at: LatLng, color: string, text: string) =>
      L.marker(at, {
        title: text,
        zIndexOffset: 3000,
        icon: L.divIcon({
          className: "",
          // A dot on the exact spot, a short stem and the label above it.
          html: `<span style="position:relative;display:block;width:0;height:0"><span style="position:absolute;left:-7px;top:-7px;width:10px;height:10px;border-radius:9999px;background:${color};border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4)"></span><span style="position:absolute;left:-1px;top:-24px;width:2px;height:18px;background:${color}"></span><span style="position:absolute;left:0;top:-24px;transform:translate(-50%,-100%);display:flex;align-items:center;gap:4px;white-space:nowrap;border-radius:9999px;background:${color};color:#fff;font:800 11px/1 system-ui,sans-serif;padding:5px 9px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.4)">⚑ ${text}</span></span>`,
          iconSize: [0, 0],
        }),
      })
        .bindTooltip(text)
        .addTo(layer);
    if (sameSpot) flag(start, "#15803D", "Start / Finish");
    else {
      flag(start, "#15803D", "Start");
      flag(finish, "#B91C1C", "Finish");
    }

    for (const p of points) {
      const meta = POINT_META[p.type] ?? POINT_META.INFO;
      const selected = p.id === selectedPointId;
      const mk = L.marker([p.lat, p.lng], {
        title: p.name,
        zIndexOffset: selected ? 1000 : 500,
        icon: L.divIcon({ className: "", html: pinHtml(meta.color, meta.glyph, selected), iconSize: selected ? [30, 30] : [24, 24], iconAnchor: selected ? [15, 15] : [12, 12] }),
      })
        .bindTooltip(`<strong>${esc(p.name)}</strong><br/>${esc(meta.label)} · ${p.km.toFixed(1)} km`, { direction: "top", offset: [0, -10] })
        .addTo(layer);
      mk.on("click", () => pointClickRef.current?.(p.id));
    }

    if (runner) {
      runnerFacingRef.current = 1;
      runnerRef.current = L.marker(start, {
        interactive: false,
        keyboard: false,
        zIndexOffset: 1200,
        icon: L.divIcon({
          className: "",
          html: `<span style="position:relative;display:block;width:58px;height:60px;margin:-50px 0 0 -29px;pointer-events:none;filter:drop-shadow(0 0 6px rgba(255,0,128,.75)) drop-shadow(0 3px 5px rgba(0,0,0,.45))">
<svg class="rm-runner-svg" viewBox="0 0 80 82" width="58" height="60" xmlns="http://www.w3.org/2000/svg" style="display:block;transition:transform 180ms ease;transform-origin:center bottom">
  <defs>
    <linearGradient id="rm-jersey-red" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FF0080"/>
      <stop offset="50%" stop-color="#FF2A00"/>
      <stop offset="100%" stop-color="#FFEE00"/>
    </linearGradient>
    <linearGradient id="rm-jersey-blue" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#00F5FF"/>
      <stop offset="50%" stop-color="#00FF66"/>
      <stop offset="100%" stop-color="#FFFF00"/>
    </linearGradient>
    <style>
      @keyframes rm-body { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-3px)} }
      @keyframes rm-sh { 0%,100%{transform:scaleX(1);opacity:.28} 50%{transform:scaleX(.84);opacity:.18} }
      @keyframes rm-l1 { 0%,100%{transform:rotate(-34deg)} 50%{transform:rotate(32deg)} }
      @keyframes rm-l2 { 0%,100%{transform:rotate(32deg)} 50%{transform:rotate(-34deg)} }
      @keyframes rm-k1 { 0%,100%{transform:rotate(14deg)} 25%{transform:rotate(58deg)} 50%{transform:rotate(8deg)} 75%{transform:rotate(42deg)} }
      @keyframes rm-k2 { 0%,100%{transform:rotate(8deg)} 25%{transform:rotate(42deg)} 50%{transform:rotate(14deg)} 75%{transform:rotate(58deg)} }
      @keyframes rm-a1 { 0%,100%{transform:rotate(34deg)} 50%{transform:rotate(-36deg)} }
      @keyframes rm-a2 { 0%,100%{transform:rotate(-36deg)} 50%{transform:rotate(34deg)} }
      @keyframes rm-pony { 0%,100%{transform:rotate(-8deg)} 50%{transform:rotate(12deg)} }
      .rm-r1{animation:rm-body .52s ease-in-out infinite}
      .rm-r2{animation:rm-body .52s ease-in-out -.26s infinite}
      .rm-s1{transform-origin:24px 74px;animation:rm-sh .52s ease-in-out infinite}
      .rm-s2{transform-origin:52px 68px;animation:rm-sh .52s ease-in-out -.26s infinite}
      .rm-r1 .hip-l{transform-origin:22px 44px;animation:rm-l1 .52s ease-in-out infinite}
      .rm-r1 .hip-r{transform-origin:26px 44px;animation:rm-l2 .52s ease-in-out infinite}
      .rm-r1 .kn-l{transform-origin:22px 57px;animation:rm-k1 .52s ease-in-out infinite}
      .rm-r1 .kn-r{transform-origin:26px 57px;animation:rm-k2 .52s ease-in-out infinite}
      .rm-r1 .arm-l{transform-origin:20px 26px;animation:rm-a1 .52s ease-in-out infinite}
      .rm-r1 .arm-r{transform-origin:28px 26px;animation:rm-a2 .52s ease-in-out infinite}
      .rm-r2 .hip-l{transform-origin:50px 39px;animation:rm-l2 .52s ease-in-out -.08s infinite}
      .rm-r2 .hip-r{transform-origin:54px 39px;animation:rm-l1 .52s ease-in-out -.08s infinite}
      .rm-r2 .kn-l{transform-origin:50px 51px;animation:rm-k2 .52s ease-in-out -.08s infinite}
      .rm-r2 .kn-r{transform-origin:54px 51px;animation:rm-k1 .52s ease-in-out -.08s infinite}
      .rm-r2 .arm-l{transform-origin:48px 22px;animation:rm-a2 .52s ease-in-out -.08s infinite}
      .rm-r2 .arm-r{transform-origin:56px 22px;animation:rm-a1 .52s ease-in-out -.08s infinite}
      .rm-pony{transform-origin:50px 14px;animation:rm-pony .52s ease-in-out infinite}
    </style>
  </defs>
  <ellipse class="rm-s1" cx="24" cy="74" rx="11" ry="3" fill="#000"/>
  <ellipse class="rm-s2" cx="52" cy="68" rx="10" ry="2.7" fill="#000"/>
  <!-- Runner 2 (back-right, female) -->
  <g class="rm-r2">
    <g class="arm-r"><path d="M56 22l4 8-3 5" fill="none" stroke="#C58C66" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></g>
    <g class="hip-r"><path d="M54 39l0 12" stroke="#111827" stroke-width="5.2" stroke-linecap="round"/><g class="kn-r"><path d="M54 51l-1 11" stroke="#C58C66" stroke-width="4.2" stroke-linecap="round"/><ellipse cx="55.5" cy="63" rx="4" ry="2.1" fill="#F472B6"/></g></g>
    <g transform="rotate(8 52 30)">
      <path class="rm-pony" d="M50 13c-4 1-6 4-7 7 3-1 5-2 7-4" fill="#1F2937"/>
      <circle cx="53.5" cy="14" r="4.8" fill="#C58C66"/>
      <path d="M49 12.5c0-3 2.5-4.5 5.2-4.2 2.2.2 3.8 1.5 4.2 3.2-2.2-.8-4.5-.8-6.4.4z" fill="#1F2937"/>
      <path d="M47 21.5c0-2 2-3.2 5.2-3.2s5.2 1.2 5.2 3.2l.8 15h-12l.8-15z" fill="url(#rm-jersey-blue)" stroke="#FFFFFF" stroke-width="1.1"/>
      <rect x="51" y="24" width="5" height="3.8" rx=".7" fill="#FFFFFF"/>
      <path d="M46.8 35.5h10.8l1 6.2H46z" fill="#111827"/>
    </g>
    <g class="hip-l"><path d="M50 39l0 12" stroke="#111827" stroke-width="5.2" stroke-linecap="round"/><g class="kn-l"><path d="M50 51l-1 11" stroke="#C58C66" stroke-width="4.2" stroke-linecap="round"/><ellipse cx="51.5" cy="63" rx="4" ry="2.1" fill="#FCE7F3"/></g></g>
    <g class="arm-l"><path d="M48 22l4 8-2 5" fill="none" stroke="#C58C66" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></g>
  </g>
  <!-- Runner 1 (front-left, male) -->
  <g class="rm-r1">
    <g class="arm-r"><path d="M28 26l4 9-3 6" fill="none" stroke="#B47B56" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>
    <g class="hip-r"><path d="M26 44l0 13" stroke="#111827" stroke-width="5.8" stroke-linecap="round"/><g class="kn-r"><path d="M26 57l-1 12" stroke="#B47B56" stroke-width="4.6" stroke-linecap="round"/><ellipse cx="27.5" cy="70" rx="4.4" ry="2.3" fill="#F8FAFC"/></g></g>
    <g transform="rotate(9 24 34)">
      <circle cx="25.5" cy="17.5" r="5.3" fill="#B47B56"/>
      <path d="M20.5 16c0-3.2 2.8-5 5.8-4.6 2.2.3 3.9 1.6 4.4 3.4-2-.9-5-.8-7.4.6z" fill="#111827"/>
      <path d="M18.5 25c0-2.2 2.2-3.6 5.8-3.6s5.8 1.4 5.8 3.6l.9 16.5H17.6l.9-16.5z" fill="url(#rm-jersey-red)" stroke="#FFFFFF" stroke-width="1.1"/>
      <rect x="23" y="28" width="5.5" height="4.2" rx=".7" fill="#FFFFFF"/>
      <path d="M18 40.5h12l1.2 6.8H17.2z" fill="#111827"/>
    </g>
    <g class="hip-l"><path d="M22 44l0 13" stroke="#111827" stroke-width="5.8" stroke-linecap="round"/><g class="kn-l"><path d="M22 57l-1 12" stroke="#B47B56" stroke-width="4.6" stroke-linecap="round"/><ellipse cx="23.5" cy="70" rx="4.4" ry="2.3" fill="#38BDF8"/></g></g>
    <g class="arm-l"><path d="M20 26l4 9-2.5 6" fill="none" stroke="#B47B56" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>
  </g>
</svg></span>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
      }).addTo(layer);
    }
    map.fitBounds(L.latLngBounds(latlngs), { padding: [36, 36] });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pathKey stands for the path; points / selection redraw too
  }, [ready, pathKey, points, selectedPointId, runner]);

  // Runner animation: only while on screen, playing, and the visitor has not asked for reduced motion.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    // Read after mount so server and browser HTML match (the preference is browser-only).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReduced(mq.matches);
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!runner || !ready || !playing || !visible || reduced || path.length < 2) return;
    const total = pathLength(path);
    let raf = 0;
    let startAt: number | null = null;
    const tick = (t: number) => {
      if (startAt === null) startAt = t;
      const frac = ((t - startAt) / 1000 / RUN_SECONDS) % 1;
      const dist = frac * total;
      const cur = pointAt(path, dist);
      const ahead = pointAt(path, Math.min(total, dist + Math.max(20, total * 0.004)));
      const dx = ahead[1] - cur[1];
      if (Math.abs(dx) > 1e-6) {
        const nextFacing: 1 | -1 = dx >= 0 ? 1 : -1;
        if (nextFacing !== runnerFacingRef.current) {
          runnerFacingRef.current = nextFacing;
          const svg = runnerRef.current?.getElement()?.querySelector<SVGElement>(".rm-runner-svg");
          if (svg) svg.style.transform = nextFacing === -1 ? "scaleX(-1)" : "scaleX(1)";
        }
      }
      runnerRef.current?.setLatLng(cur);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pathKey stands for the path
  }, [runner, ready, playing, visible, reduced, pathKey]);

  // Full screen (the whole map card), keeping Leaflet's size in step.
  useEffect(() => {
    const onChange = () => {
      setFull(document.fullscreenElement === wrapRef.current);
      setTimeout(() => mapRef.current?.invalidateSize(), 60);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrapRef.current?.requestFullscreen?.();
  };

  return (
    <div ref={wrapRef} className={`relative isolate overflow-hidden rounded-2xl border border-charcoal-200 bg-charcoal-100 ${className}`}>
      <div ref={mapEl} role="region" aria-label={label} className={`h-full w-full ${onMapClick ? "cursor-crosshair" : ""}`} />

      <div className="absolute right-3 top-3 z-[500] flex flex-col items-end gap-2">
        <div className="relative">
          <button
            type="button"
            onClick={() => setStyleOpen((o) => !o)}
            aria-expanded={styleOpen}
            aria-haspopup="menu"
            className="inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-charcoal-900 shadow-md ring-1 ring-black/5 hover:bg-charcoal-50"
          >
            <LuLayers className="h-4 w-4" aria-hidden /> Map style
          </button>
          {styleOpen ? (
            <div role="menu" className="absolute right-0 mt-1 w-36 overflow-hidden rounded-xl bg-white py-1 shadow-lg ring-1 ring-black/10">
              {(Object.keys(MAP_STYLES) as MapStyleKey[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="menuitemradio"
                  aria-checked={style === k}
                  onClick={() => {
                    setStyle(k);
                    setStyleOpen(false);
                  }}
                  className={`block w-full px-3 py-2 text-left text-sm ${style === k ? "bg-charcoal-100 font-bold text-charcoal-900" : "text-charcoal-700 hover:bg-charcoal-50"}`}
                >
                  {MAP_STYLES[k].label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={toggleFull}
          aria-label={full ? "Exit full screen" : "Full screen"}
          title={full ? "Exit full screen" : "Full screen"}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white text-charcoal-900 shadow-md ring-1 ring-black/5 hover:bg-charcoal-50"
        >
          {full ? <LuShrink className="h-4 w-4" aria-hidden /> : <LuExpand className="h-4 w-4" aria-hidden />}
        </button>
        {runner && !reduced && path.length >= 2 ? (
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? "Pause the runner" : "Play the runner from start to finish"}
            title={playing ? "Pause the runner" : "Watch a runner go from start to finish"}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white text-charcoal-900 shadow-md ring-1 ring-black/5 hover:bg-charcoal-50"
          >
            {playing ? <LuPause className="h-4 w-4" aria-hidden /> : <LuPlay className="h-4 w-4" aria-hidden />}
          </button>
        ) : null}
      </div>
    </div>
  );
}
