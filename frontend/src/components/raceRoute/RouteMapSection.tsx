"use client";

import { useEffect, useMemo, useState } from "react";
import { LuDownload, LuMapPin } from "react-icons/lu";
import type { RaceCategoryView } from "@/lib/raceCategory";
import {
  POINT_META,
  ROUTE_KIND_LABEL,
  ROUTE_POINT_TYPES,
  formatKm,
  officialKm,
  routeToGpx,
  type ApiRaceRoute,
  type RoutePointType,
} from "@/lib/raceRoute";
import { SectionHeading } from "@/components/home/SectionHeading";
import { RouteMap } from "./RouteMap";

/** "42.2 KM" → "42.195K", "10 KM" → "10K". */
function shortDistance(distance: string): string {
  const km = officialKm(distance);
  if (km === null) return distance;
  // The half marathon is 21.0975 km; race sites write it 21.097K.
  return `${km === 21.0975 ? "21.097" : String(Number(km.toFixed(3)))}K`;
}

function fallbackPhotoFor(km: number): string {
  if (km >= 30) return "/images/home/hero-scene.jpg";
  if (km >= 18) return "/images/home/tile-valley.jpg";
  if (km >= 9) return "/images/home/tile-runners.jpg";
  if (km >= 4) return "/images/home/tile-heritage.jpg";
  return "/images/why_family_experience.png";
}

/**
 * "Route Map": pick a race, see its course on a map (km labels, start / finish, water, medical and other points,
 * a runner going from start to finish) with the official vs mapped distance, the course type and a Google Maps
 * link. A race without a route shows its category image (the fallback) and "route map coming soon".
 */
export function RouteMapSection({ categories, routes }: { categories: RaceCategoryView[]; routes: ApiRaceRoute[] }) {
  const byId = useMemo(() => new Map(routes.map((r) => [r.categoryId, r])), [routes]);
  // Match ascending order of Race Categories (2K → 5K → 7K → 10K → 21.1K → 35K).
  const races = useMemo(() => [...categories].sort((a, b) => a.ops.distanceKm - b.ops.distanceKm), [categories]);
  const [selectedId, setSelectedId] = useState(() => (races.find((c) => byId.has(c.id)) ?? races[0])?.id ?? null);
  const [openType, setOpenType] = useState<RoutePointType | null>(null);

  useEffect(() => {
    const onSelect = (e: Event) => {
      const id = (e as CustomEvent<{ categoryId?: string }>).detail?.categoryId;
      if (id && races.some((r) => r.id === id)) {
        setSelectedId(id);
        setOpenType(null);
      }
    };
    window.addEventListener("rajgir:select-route", onSelect);
    return () => window.removeEventListener("rajgir:select-route", onSelect);
  }, [races]);

  // Only shown once at least one race has a route; until then the category cards carry the images.
  if (routes.length === 0 || races.length === 0) return null;
  const race = races.find((c) => c.id === selectedId) ?? races[0];
  const route = byId.get(race.id) ?? null;
  const official = officialKm(race.distance);
  const groups = ROUTE_POINT_TYPES.map((t) => ({ type: t, items: (route?.points ?? []).filter((p) => p.type === t) })).filter((g) => g.items.length > 0);

  const downloadGpx = () => {
    if (!route?.path) return;
    const blob = new Blob([routeToGpx({ title: `${race.title} (${race.distance})`, path: route.path, points: route.points })], { type: "application/gpx+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rajgir-${race.distance.toLowerCase().replace(/[^a-z0-9.]+/g, "")}-route.gpx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section id="route-map" className="rd-section scroll-mt-24" aria-labelledby="route-map-heading">
      <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Route Map"
          title="See every course before race day"
          subtitle=""
          align="center"
        />

        <div role="tablist" aria-label="Choose a race" className="mb-5 flex flex-wrap justify-center gap-2">
          {races.map((c) => {
            const on = c.id === race.id;
            return (
              <button
                key={c.id}
                id={`route-tab-${c.id}`}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls="route-panel"
                onClick={() => {
                  setSelectedId(c.id);
                  setOpenType(null);
                }}
                className={`min-w-[104px] rounded-2xl border px-4 py-2.5 text-center transition ${on ? "border-transparent bg-[#14532D] text-white shadow-lg" : "border-[var(--rd-line)] bg-white text-[var(--rd-ink)] hover:border-[#14532D]/40"
                  }`}
              >
                <span className="block text-[18px] font-bold leading-6">{shortDistance(c.distance)}</span>
                <span className={`block text-[12px] font-medium ${on ? "text-white/85" : "text-[var(--rd-mute)]"}`}>{c.title}</span>
              </button>
            );
          })}
        </div>

        <div id="route-panel" role="tabpanel" aria-labelledby={`route-tab-${race.id}`} className="grid gap-5 lg:grid-cols-[1fr_340px]">
          {route?.path ? (
            <RouteMap path={route.path} points={route.points} label={`Course map of the ${race.title} (${race.distance})`} className="h-[380px] sm:h-[460px] lg:h-[520px]" />
          ) : (
            <div className="relative h-[380px] overflow-hidden rounded-2xl border border-[var(--rd-line)] sm:h-[460px] lg:h-[520px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={race.imageUrl?.trim() || fallbackPhotoFor(race.ops.distanceKm)} alt={`${race.title} (${race.distance})`} className="h-full w-full object-cover" />
              <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/70 via-black/10 to-transparent p-5">
                <p className="text-[15px] font-semibold text-white">The course map for this race is coming soon.</p>
              </div>
            </div>
          )}

          <aside className="rounded-2xl border border-[var(--rd-line)] bg-white p-5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="route-map-heading" className="text-[20px] font-semibold leading-7 text-[var(--rd-ink)]">
                {race.title}
              </h3>
              <span className="rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[12px] font-bold text-[#14532D]">{shortDistance(race.distance)}</span>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[var(--rd-surface)] p-3">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--rd-mute)]">Mapped distance</dt>
                <dd className="mt-1 text-[16px] font-bold text-[var(--rd-ink)]">{route?.distanceM ? formatKm(route.distanceM / 1000) : "—"}</dd>
              </div>
              <div className="rounded-xl bg-[var(--rd-surface)] p-3">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--rd-mute)]">Course</dt>
                <dd className="mt-1 text-[16px] font-bold text-[var(--rd-ink)]">{route?.kind ? ROUTE_KIND_LABEL[route.kind] : "—"}</dd>
              </div>
              {official !== null ? (
                <div className="col-span-2 rounded-xl bg-[var(--rd-surface)] px-3 py-2 flex items-center justify-between">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--rd-mute)]">Official distance</dt>
                  <dd className="text-[14px] font-bold text-[var(--rd-ink)]">{formatKm(official, 3)}</dd>
                </div>
              ) : null}
            </dl>

            {groups.length > 0 ? (
              <ul className="mt-4 space-y-1.5" aria-label="Points on the course">
                {groups.map((g) => {
                  const meta = POINT_META[g.type];
                  const open = openType === g.type;
                  return (
                    <li key={g.type}>
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setOpenType(open ? null : g.type)}
                        className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-[var(--rd-surface)]"
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ background: meta.color }} aria-hidden>
                          {meta.glyph}
                        </span>
                        <span className="flex-1 text-[14px] font-semibold text-[var(--rd-ink)]">{meta.plural}</span>
                        <span className="text-[13px] font-semibold text-[var(--rd-mute)]">{g.items.length}</span>
                      </button>
                      {open ? (
                        <ul className="mb-1 ml-9 mt-0.5 flex flex-wrap gap-1.5">
                          {g.items.map((p) => (
                            <li key={p.id} className="rounded-full border border-[var(--rd-line)] px-2.5 py-0.5 text-[12px] text-[var(--rd-ink)]">
                              {p.name.replace(/\s*\(both ways\)$/, "")} · {p.km.toFixed(1)} km
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {route?.googleMapsUrl ? (
              <div className="mt-5 space-y-2">
                <a
                  href={route.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-full border border-[var(--rd-line)] px-4 py-2.5 text-[14px] font-semibold text-[#1D4ED8] hover:bg-[#EFF6FF]"
                >
                  <LuMapPin className="h-4 w-4 text-[#DC2626]" aria-hidden /> View route in Google Maps
                </a>
                <p className="text-center text-[11.5px] leading-4 text-[var(--rd-mute)]">
                  Google Maps shows an approximate route through a few points. Follow the map here for the exact course.
                </p>
                <button
                  type="button"
                  onClick={downloadGpx}
                  className="flex w-full items-center justify-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold text-[var(--rd-ink)] hover:bg-[var(--rd-surface)]"
                >
                  <LuDownload className="h-4 w-4" aria-hidden /> Download GPX (for your watch)
                </button>
              </div>
            ) : null}
          </aside>
        </div>
      </div>
    </section>
  );
}
