import Link from "next/link";
import { LuArrowRight, LuSearch } from "react-icons/lu";
import type { ApiPublicResult, ApiPublishedRace } from "@/lib/api";
import { distanceSlug, formatDate } from "@/lib/content/format";

const STATUS_SHORT: Record<string, string> = { DNF: "DNF", DNS: "DNS", DSQ: "DSQ" };

/**
 * Leaderboard / search results. `rank` picks which rank is shown first (overall, gender or age group), so a filtered
 * leaderboard reads 1, 2, 3...
 */
export function ResultsTable({ results, rank = "overallRank", showRace = false }: { results: ApiPublicResult[]; rank?: "overallRank" | "genderRank" | "categoryRank"; showRace?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-card border border-charcoal-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-charcoal-50 text-xs font-bold uppercase text-charcoal-500">
          <tr>
            <th scope="col" className="px-3 py-3 sm:px-4">
              Pos
            </th>
            <th scope="col" className="px-3 py-3 sm:px-4">
              Runner
            </th>
            {showRace ? (
              <th scope="col" className="px-3 py-3 sm:px-4">
                Race
              </th>
            ) : null}
            <th scope="col" className="px-3 py-3 sm:px-4">
              Net time
            </th>
            <th scope="col" className="hidden px-4 py-3 md:table-cell">
              Gun time
            </th>
            <th scope="col" className="hidden px-4 py-3 sm:table-cell">
              Category
            </th>
            <th scope="col" className="hidden px-4 py-3 lg:table-cell">
              Gender / group
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-charcoal-100">
          {results.map((r) => (
            <tr key={r.id} className="hover:bg-charcoal-50">
              <td className="px-3 py-3 font-extrabold tabular-nums text-charcoal-900 sm:px-4">{r.status === "FINISHED" ? (r[rank] ?? "—") : STATUS_SHORT[r.status]}</td>
              <td className="px-3 py-3 sm:px-4">
                <Link href={`/results/runner/${r.id}`} className="font-semibold text-charcoal-900 hover:text-brand-red hover:underline">
                  {r.name}
                </Link>
                <p className="text-xs text-charcoal-500">{r.bib ? `Bib ${r.bib}` : null}</p>
              </td>
              {showRace ? <td className="px-3 py-3 text-xs font-semibold sm:px-4">{r.distance}</td> : null}
              <td className="px-3 py-3 font-semibold tabular-nums sm:px-4">{r.netTime ?? "—"}</td>
              <td className="hidden px-4 py-3 tabular-nums text-charcoal-600 md:table-cell">{r.gunTime ?? "—"}</td>
              <td className="hidden px-4 py-3 text-xs text-charcoal-600 sm:table-cell">{r.ageCategory ?? "—"}</td>
              <td className="hidden px-4 py-3 tabular-nums text-charcoal-600 lg:table-cell">
                {r.genderRank ?? "—"} / {r.categoryRank ?? "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** GET search form (works without JavaScript). */
export function ResultSearchForm({
  action,
  defaultValue,
  placeholder = "Search by name or bib",
  hidden,
  minLength = 2,
}: {
  action: string;
  defaultValue?: string;
  placeholder?: string;
  hidden?: Record<string, string | undefined>;
  minLength?: number;
}) {
  return (
    <form method="get" action={action} role="search" className="flex w-full gap-2 sm:max-w-md">
      {Object.entries(hidden ?? {}).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <label className="relative min-w-0 flex-1">
        <span className="sr-only">{placeholder}</span>
        <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400" aria-hidden />
        <input name="q" type="search" defaultValue={defaultValue} minLength={minLength} maxLength={60} placeholder={placeholder} className="h-11 w-full rounded-btn border border-charcoal-300 bg-white pl-9 pr-3 text-sm focus:border-brand-red focus:outline-none" />
      </label>
      <button type="submit" className="h-11 shrink-0 rounded-btn bg-brand-red px-5 text-sm font-semibold text-white hover:bg-brand-red-dark">
        Search
      </button>
    </form>
  );
}

/** One card per published race, linking to its leaderboard. */
export function RaceCards({ races }: { races: ApiPublishedRace[] }) {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {races.map((r) => (
        <li key={r.distance}>
          <Link href={`/results/leaderboards/${distanceSlug(r.distance)}`} className="group block rounded-card border border-charcoal-200 bg-white p-5 shadow-2xs transition hover:border-brand-red/40 hover:shadow-sm">
            <p className="font-barlow text-3xl font-bold text-brand-red">{r.distance}</p>
            <h3 className="mt-1 font-bold text-charcoal-900 group-hover:text-brand-red">{r.title}</h3>
            <p className="mt-2 text-sm text-charcoal-600">
              {r.finishers.toLocaleString("en-IN")} finishers{r.publishedAt ? ` · published ${formatDate(r.publishedAt)}` : ""}
            </p>
            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-red">
              Leaderboard <LuArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
