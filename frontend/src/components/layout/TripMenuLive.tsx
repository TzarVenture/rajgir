"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LuArrowRight, LuBadgeCheck, LuBed, LuCarFront } from "react-icons/lu";
import { groupTripMenu } from "@/lib/tripMenu";
import type { TripMenuData } from "@/lib/tripMenu";

/** How long a loaded menu is reused before the next open fetches again. */
const FRESH_MS = 60_000;

let cached: { at: number; data: TripMenuData } | null = null;
let inflight: Promise<TripMenuData> | null = null;

function loadTripMenu(): Promise<TripMenuData> {
  if (cached && Date.now() - cached.at < FRESH_MS) return Promise.resolve(cached.data);
  if (!inflight) {
    inflight = fetch("/api/tourism/menu", { headers: { accept: "application/json" } })
      .then((r) => (r.ok ? (r.json() as Promise<TripMenuData>) : Promise.reject(new Error(String(r.status)))))
      .then((data) => {
        if (data.ok) cached = { at: Date.now(), data };
        return data;
      })
      .catch((): TripMenuData => ({ ok: false, total: 0, kindCounts: {}, items: [] }))
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/**
 * "Plan Your Trip" menu body: the live stays, packages, transfers and tours that admins and
 * tourism/hotel partners published. `desktop` is the mega-menu grid, `mobile` the drawer list.
 */
export function TripMenuLive({ variant, onNavigate }: { variant: "desktop" | "mobile"; onNavigate?: () => void }) {
  const [data, setData] = useState<TripMenuData | null>(cached?.data ?? null);

  useEffect(() => {
    let live = true;
    loadTripMenu().then((d) => {
      if (live) setData(d);
    });
    return () => {
      live = false;
    };
  }, []);

  const desktop = variant === "desktop";
  const perGroup = desktop ? 4 : 3;

  if (!data) {
    return (
      <div className={desktop ? "grid grid-cols-2 gap-8" : "space-y-2 px-2 py-2"} aria-busy="true" aria-label="Loading stays and tours">
        {[0, 1].map((i) => (
          <div key={i} className="space-y-2">
            <div className="h-3 w-28 animate-pulse rounded bg-[#F3F4F6]" />
            <div className="h-10 animate-pulse rounded-lg bg-[#F3F4F6]" />
            <div className="h-10 animate-pulse rounded-lg bg-[#F3F4F6]" />
          </div>
        ))}
      </div>
    );
  }

  if (!data.ok || data.total === 0) {
    return (
      <div className={desktop ? "rounded-xl border border-dashed border-[#E5E7EB] p-6" : "px-2 py-3"}>
        <p className="text-sm font-bold text-[#111827]">{data.ok ? "No stays or tours listed yet" : "Stays and tours could not be loaded"}</p>
        <p className="mt-1 text-xs text-[#6B7280]">
          {data.ok
            ? "Approved hotels and tour partners will appear here as soon as they publish."
            : "Please try again in a moment, or open the tourism page."}
        </p>
        <div className="mt-3 flex flex-wrap gap-4 text-xs font-bold">
          <Link href="/tourism" onClick={onNavigate} className="text-[#E31B23] hover:underline">
            Open the tourism page
          </Link>
          <Link href="/register/tourism" onClick={onNavigate} className="text-[#4B5563] hover:text-[#E31B23] hover:underline">
            List your hotel or tours
          </Link>
        </div>
      </div>
    );
  }

  const groups = groupTripMenu(data, perGroup);

  return (
    <div className={desktop ? "grid grid-cols-2 gap-8" : "space-y-3 py-1"}>
      {groups.map((g) => {
        const Icon = g.key === "stays" ? LuBed : LuCarFront;
        return (
          <div key={g.key}>
            <p className={`mb-2 text-[11px] font-extrabold uppercase tracking-wider text-[#9CA3AF] ${desktop ? "" : "px-2"}`}>
              {g.title} {g.count ? <span className="text-[#C4C8CE]">({g.count})</span> : null}
            </p>
            {g.items.length === 0 ? (
              <p className={`text-xs text-[#6B7280] ${desktop ? "p-2" : "px-2"}`}>None listed yet.</p>
            ) : (
              <ul className="space-y-0.5">
                {g.items.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/tourism/${p.id}`}
                      onClick={onNavigate}
                      className={`group flex items-start gap-3 rounded-lg hover:bg-[#F9FAFB] ${desktop ? "p-2" : "min-h-12 px-2 py-2.5 hover:bg-white"}`}
                    >
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F3F4F6] text-[#4B5563] group-hover:bg-[#FEF2F2] group-hover:text-[#E31B23]">
                        <Icon className="h-[18px] w-[18px]" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-[#111827] group-hover:text-[#E31B23]">{p.title}</span>
                        <span className="flex items-center gap-1 text-xs leading-snug text-[#6B7280]">
                          <span className="truncate">{p.partnerName}</span>
                          {p.verified ? <LuBadgeCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-label="Verified partner" /> : null}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-xs font-bold text-[#111827]">
                        {inr(p.priceInr)}
                        <span className="block font-medium text-[#9CA3AF]">/ {p.unitLabel}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {g.count > g.items.length ? (
              <Link
                href={g.href}
                onClick={onNavigate}
                className={`mt-1 inline-flex items-center gap-1 text-xs font-bold text-[#E31B23] hover:underline ${desktop ? "px-2" : "min-h-10 px-2"}`}
              >
                View all {g.count} <LuArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
