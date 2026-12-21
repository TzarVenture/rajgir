"use client";

import { useMemo, useState } from "react";
import { LuBed, LuMap, LuSlidersHorizontal, LuX } from "react-icons/lu";
import { Button, EmptyState, Field, Select, TextInput } from "@/components/ui";
import { PackageCard } from "@/components/tourism/PackageCard";
import { TourismMap, type MapPin } from "@/components/tourism/TourismMap";
import type { ApiTourismPackage, ApiTourismStartLine } from "@/lib/api";
import { AMENITIES, DEFAULT_FILTERS, TOURISM_KINDS, filterPackages, type TourismFilters, type TourismSort } from "@/lib/tourismPackages";

const SORTS: { value: TourismSort; label: string }[] = [
  { value: "recommended", label: "Recommended" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
  { value: "distance", label: "Nearest to start line" },
  { value: "rating", label: "Best rated" },
];

const DISTANCES = [2, 5, 10, 20];
/** Amenities offered as quick filters (the most asked for). */
const QUICK_AMENITIES = ["AC", "WIFI", "BREAKFAST", "PARKING", "RACE_SHUTTLE", "EARLY_BREAKFAST"];

/**
 * Bookable offers on the public Tourism page: filter by type, price, distance from the start line, date and
 * amenities; sort; and see the partners on a map. Filtering happens in the browser over the live list.
 */
export function TourismBrowser({ packages, startLine }: { packages: ApiTourismPackage[]; startLine: ApiTourismStartLine | null }) {
  const [f, setF] = useState<TourismFilters>(DEFAULT_FILTERS);
  const [showMap, setShowMap] = useState(true);
  const set = <K extends keyof TourismFilters>(k: K, v: TourismFilters[K]) => setF((prev) => ({ ...prev, [k]: v }));
  const shown = useMemo(() => filterPackages(packages, f), [packages, f]);
  const priceSteps = useMemo(() => {
    const prices = [...new Set(packages.map((p) => p.priceInr))].sort((a, b) => a - b);
    const steps = [1000, 2000, 3000, 5000, 8000, 12000, 20000].filter((s) => s >= (prices[0] ?? 0));
    return steps.length ? steps : [prices[prices.length - 1] ?? 5000];
  }, [packages]);
  const changed = JSON.stringify(f) !== JSON.stringify(DEFAULT_FILTERS);

  const pins = useMemo<MapPin[]>(() => {
    const out: MapPin[] = [];
    if (startLine) out.push({ id: "start", latitude: startLine.latitude, longitude: startLine.longitude, label: `${startLine.name} (start / finish, approximate)`, kind: "start" });
    const seen = new Set<string>();
    for (const p of shown) {
      const partner = p.partner;
      if (seen.has(partner.id) || partner.latitude == null || partner.longitude == null) continue;
      seen.add(partner.id);
      out.push({
        id: partner.id,
        latitude: partner.latitude,
        longitude: partner.longitude,
        label: `${partner.businessName}${partner.distanceKm != null ? ` · about ${partner.distanceKm} km from the start` : ""}`,
        href: `/tourism/hotel/${partner.id}`,
      });
    }
    return out;
  }, [shown, startLine]);

  if (!packages.length) {
    return (
      <EmptyState
        icon={LuBed}
        title="Partner stays are being added"
        description="Verified hotels, homestays, race-weekend packages, transfers and tours will appear here, bookable with your Rajgir Marathon account. Book early: race weekend is peak season."
      />
    );
  }

  return (
    <div>
      <form
        aria-label="Filter stays and travel"
        className="rounded-card border border-charcoal-200 bg-white p-4"
        onSubmit={(e) => e.preventDefault()}
      >
        <div className="mb-3 flex items-center gap-2 text-sm font-bold text-charcoal-800">
          <LuSlidersHorizontal className="h-4 w-4" aria-hidden /> Find what suits you
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Type" htmlFor="tf-kind">
            <Select id="tf-kind" value={f.kind} onChange={(e) => set("kind", e.target.value)}>
              <option value="">All types</option>
              {TOURISM_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.value === "STAY" ? "Rooms (stays)" : k.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Max price" htmlFor="tf-price">
            <Select id="tf-price" value={f.maxPrice ?? ""} onChange={(e) => set("maxPrice", e.target.value ? Number(e.target.value) : null)}>
              <option value="">Any price</option>
              {priceSteps.map((p) => (
                <option key={p} value={p}>
                  Up to ₹{p.toLocaleString("en-IN")}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Distance from start" htmlFor="tf-dist">
            <Select id="tf-dist" value={f.maxDistanceKm ?? ""} onChange={(e) => set("maxDistanceKm", e.target.value ? Number(e.target.value) : null)}>
              <option value="">Any distance</option>
              {DISTANCES.map((d) => (
                <option key={d} value={d}>
                  Within {d} km
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Available on" htmlFor="tf-date">
            <TextInput id="tf-date" type="date" value={f.date} onChange={(e) => set("date", e.target.value)} />
          </Field>
          <Field label="Sort by" htmlFor="tf-sort">
            <Select id="tf-sort" value={f.sort} onChange={(e) => set("sort", e.target.value as TourismSort)}>
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <fieldset className="mt-3">
          <legend className="sr-only">Amenities</legend>
          <div className="flex flex-wrap gap-2">
            {QUICK_AMENITIES.map((a) => {
              const on = f.amenities.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set("amenities", on ? f.amenities.filter((x) => x !== a) : [...f.amenities, a])}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    on ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
                  }`}
                >
                  {AMENITIES.find((x) => x.value === a)?.label ?? a}
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-charcoal-600" aria-live="polite">
            {shown.length} of {packages.length} offer{packages.length === 1 ? "" : "s"}
          </p>
          <div className="flex gap-2">
            {changed ? (
              <Button type="button" variant="tertiary" size="sm" onClick={() => setF(DEFAULT_FILTERS)}>
                <LuX className="h-4 w-4" aria-hidden /> Clear filters
              </Button>
            ) : null}
            <Button type="button" variant="secondary" size="sm" aria-pressed={showMap} onClick={() => setShowMap((v) => !v)}>
              <LuMap className="h-4 w-4" aria-hidden /> {showMap ? "Hide map" : "Show map"}
            </Button>
          </div>
        </div>
      </form>

      {showMap && pins.length > 1 ? (
        <div className="mt-4">
          <TourismMap pins={pins} />
          <p className="mt-1 text-[11px] text-charcoal-500">
            Distances are approximate straight-line distances from each partner&apos;s map pin to the start line, not road distances.
          </p>
        </div>
      ) : null}

      {shown.length ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((p) => (
            <PackageCard key={p.id} pkg={p} />
          ))}
        </div>
      ) : (
        <div className="mt-4">
          <EmptyState icon={LuBed} title="Nothing matches these filters" description="Try a higher price, a longer distance or fewer amenities." />
        </div>
      )}
    </div>
  );
}
