"use client";

import Link from "next/link";
import { useState } from "react";
import type { ApiPublicResult } from "@/lib/api";
import { distanceSlug } from "@/lib/content/format";
import { ResultsTable } from "./ResultsTable";

export interface LeaderboardPreview {
  distance: string;
  title: string;
  total: number;
  items: ApiPublicResult[];
}

export function StackedLeaderboard({ boards }: { boards: LeaderboardPreview[] }) {
  const [selected, setSelected] = useState(0);
  const active = boards[selected] ?? boards[0];
  if (!active) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Race distances">
          {boards.map((b, i) => (
            <button
              key={b.distance}
              type="button"
              role="tab"
              aria-selected={i === selected}
              onClick={() => setSelected(i)}
              className={`rounded-full border px-4 py-1.5 text-sm font-bold transition ${
                i === selected
                  ? "border-brand-red bg-brand-red text-white"
                  : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
              }`}
            >
              {b.distance} ({b.total})
            </button>
          ))}
        </div>
        <Link
          href={`/results/leaderboards/${distanceSlug(active.distance)}`}
          className="text-sm font-bold text-brand-red hover:underline"
        >
          Full {active.distance} leaderboard &amp; filters →
        </Link>
      </div>

      <ResultsTable results={active.items} />
    </div>
  );
}
