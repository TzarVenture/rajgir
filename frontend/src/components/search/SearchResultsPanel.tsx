"use client";

import Link from "next/link";
import { LuCornerDownLeft } from "react-icons/lu";
import { Badge } from "@/components/ui";
import { AUDIENCES } from "@/lib/navigation/audiences";
import { NAV_ICONS } from "@/lib/navigation/icons";
import { GROUP_ORDER, POPULAR_SEARCHES } from "@/lib/navigation/search";
import type { SearchEntry } from "@/lib/navigation/search";

/**
 * The list shown under a search field: popular shortcuts when empty, grouped results while typing.
 * Presentational only; state and keyboard handling live in lib/useSearchBox.
 */
export function SearchResultsPanel({
  id,
  query,
  ordered,
  showPopular,
  active,
  onActive,
  onPick,
}: {
  id: string;
  query: string;
  ordered: SearchEntry[];
  showPopular: boolean;
  active: number;
  onActive: (i: number) => void;
  onPick: () => void;
}) {
  return (
    <div id={id} role="listbox" aria-label="Search results" className="max-h-[min(60vh,28rem)] overflow-y-auto overscroll-contain p-2">
      {showPopular ? (
        <>
          <p className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-charcoal-400">Popular</p>
          {POPULAR_SEARCHES.map((p, i) => {
            const Icon = NAV_ICONS[p.icon];
            return (
              <Link
                key={p.href}
                id={`${id}-opt-${i}`}
                href={p.href}
                role="option"
                aria-selected={i === active}
                onClick={onPick}
                onMouseEnter={() => onActive(i)}
                className={`flex items-center gap-3 rounded-btn px-3 py-2.5 text-sm font-semibold ${i === active ? "bg-[#FBF3E0] text-[#7A4F05]" : "text-charcoal-800"}`}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden />
                {p.title}
              </Link>
            );
          })}
          <p className="px-3 pb-1 pt-4 text-[11px] font-bold uppercase tracking-wider text-charcoal-400">I am a…</p>
          <div className="flex flex-wrap gap-2 px-3 pb-2">
            {AUDIENCES.map((a) => (
              <Link
                key={a.id}
                href={`/how-it-works/${a.id}`}
                onClick={onPick}
                className="rounded-full border border-charcoal-200 bg-white px-3 py-1.5 text-xs font-semibold text-charcoal-700 hover:border-[#C78A12] hover:text-[#7A4F05]"
              >
                {a.title}
              </Link>
            ))}
          </div>
        </>
      ) : ordered.length === 0 ? (
        <div className="px-4 py-10 text-center text-sm text-charcoal-500">
          No results for <span className="font-semibold text-charcoal-800">&ldquo;{query}&rdquo;</span>. Try &ldquo;register&rdquo;, &ldquo;hotel&rdquo; or &ldquo;results&rdquo;.
        </div>
      ) : (
        GROUP_ORDER.map((group) => {
          const items = ordered.filter((r) => r.group === group);
          if (!items.length) return null;
          return (
            <div key={group}>
              <p className="px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-charcoal-400">{group}</p>
              {items.map((r) => {
                const i = ordered.indexOf(r);
                const Icon = r.icon ? NAV_ICONS[r.icon] : null;
                return (
                  <Link
                    key={`${r.href}|${r.title}`}
                    id={`${id}-opt-${i}`}
                    href={r.href}
                    role="option"
                    aria-selected={i === active}
                    onClick={onPick}
                    onMouseEnter={() => onActive(i)}
                    className={`flex items-start gap-3 rounded-btn px-3 py-2.5 ${i === active ? "bg-[#FBF3E0]" : ""}`}
                  >
                    {Icon ? <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${i === active ? "text-[#B7791F]" : "text-charcoal-500"}`} aria-hidden /> : null}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-charcoal-900">{r.title}</span>
                        {r.status && r.status !== "live" ? <Badge tone={r.status === "partial" ? "warning" : "neutral"}>{r.status === "partial" ? "In progress" : "Planned"}</Badge> : null}
                      </span>
                      {r.description ? <span className="block truncate text-xs text-charcoal-500">{r.description}</span> : null}
                    </span>
                    {i === active ? <LuCornerDownLeft className="mt-1 h-4 w-4 shrink-0 text-charcoal-400" aria-hidden /> : null}
                  </Link>
                );
              })}
            </div>
          );
        })
      )}
    </div>
  );
}
