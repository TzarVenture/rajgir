"use client";

import { useId, useMemo, useState } from "react";
import { LuCheck, LuChevronDown, LuSearch, LuX } from "react-icons/lu";
import type { ApiEligibleCommunityRunner } from "@/lib/api";
import { Alert, Avatar, field } from "@/components/community/ui";

const NO_RACE = "__none";
/** Selected names shown as chips before collapsing the rest into "+N more". */
const CHIP_PREVIEW = 8;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

interface Props {
  /** The organiser's own registered runners (only these can be picked). */
  runners: ApiEligibleCommunityRunner[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  /** Most runners that may be picked (free places). Picking more shows a warning; the caller blocks saving. */
  limit?: number;
  disabled?: boolean;
  /** Dropdown (closed until opened) or always open (inside a dialog). */
  variant?: "dropdown" | "inline";
  label?: string;
  /** Shown when the organiser has no runners at all. */
  emptyText?: string;
}

/**
 * Multi-select for an organiser's own runners: a searchable dropdown with race-distance filters, select all
 * (of what the search shows), clear, and the picked names as removable chips. Keyboard and screen-reader
 * friendly: a disclosure button, a labelled search box and a list of real checkboxes.
 */
export default function RunnerPicker({ runners, selected, onChange, limit, disabled, variant = "dropdown", label = "Runners", emptyText }: Props) {
  const id = useId();
  const [open, setOpen] = useState(variant === "inline");
  const [q, setQ] = useState("");
  const [distance, setDistance] = useState<string>("all");
  const [showAllChips, setShowAllChips] = useState(false);

  const distances = useMemo(() => {
    const set = new Set(runners.map((r) => r.distance ?? NO_RACE));
    return [...set].sort((a, b) => (a === NO_RACE ? 1 : b === NO_RACE ? -1 : a.localeCompare(b, undefined, { numeric: true })));
  }, [runners]);

  const term = q.trim().toLowerCase();
  const shown = runners.filter(
    (r) =>
      (distance === "all" || (r.distance ?? NO_RACE) === distance) &&
      (!term || r.name.toLowerCase().includes(term) || r.email.toLowerCase().includes(term) || (r.registrationNumber ?? "").toLowerCase().includes(term)),
  );
  const allShownSelected = shown.length > 0 && shown.every((r) => selected.has(r.id));
  const picked = runners.filter((r) => selected.has(r.id));
  const over = limit !== undefined && selected.size > limit;

  function toggle(runnerId: string) {
    const next = new Set(selected);
    if (next.has(runnerId)) next.delete(runnerId);
    else next.add(runnerId);
    onChange(next);
  }

  function toggleShown() {
    const next = new Set(selected);
    if (allShownSelected) shown.forEach((r) => next.delete(r.id));
    else shown.forEach((r) => next.add(r.id));
    onChange(next);
  }

  if (runners.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-[var(--rd-line)] bg-white px-4 py-6 text-center text-[13px] text-[var(--rd-mute)]">
        {emptyText ?? "You have not registered any runners yet. Add runners to your roster from your dashboard first."}
      </p>
    );
  }

  const summary = selected.size === 0 ? `Choose ${label.toLowerCase()}` : `${plural(selected.size, "runner")} selected`;
  const chips = showAllChips ? picked : picked.slice(0, CHIP_PREVIEW);

  return (
    <div className="space-y-3">
      {variant === "dropdown" ? (
        <button
          type="button"
          disabled={disabled}
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          onClick={() => setOpen((v) => !v)}
          className={`${field} flex items-center justify-between gap-2 text-left ${selected.size === 0 ? "text-[var(--rd-mute)]" : "font-medium"}`}
        >
          <span className="truncate">{summary}</span>
          <span className="flex shrink-0 items-center gap-2 text-[12px] font-normal text-[var(--rd-mute)]">
            <span className="hidden sm:inline">{plural(runners.length, "runner")} in your roster</span>
            <span className="sm:hidden">{runners.length} in roster</span>
            <LuChevronDown className={`h-4 w-4 transition ${open ? "rotate-180" : ""}`} aria-hidden />
          </span>
        </button>
      ) : null}

      {open ? (
        <div id={`${id}-panel`} className="overflow-hidden rounded-lg border border-[var(--rd-line)] bg-white">
          <div className="space-y-2.5 border-b border-[var(--rd-line)] bg-[var(--rd-soft)]/60 p-3">
            <label className="relative block">
              <span className="sr-only">Search your runners</span>
              <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--rd-mute)]" aria-hidden />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                disabled={disabled}
                placeholder="Search by name, email or registration number"
                className={`${field} pl-9`}
              />
            </label>
            {distances.length > 1 ? (
              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Filter by race">
                {["all", ...distances].map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={distance === d}
                    onClick={() => setDistance(d)}
                    className={`h-8 shrink-0 rounded-full border px-3 text-[12px] font-medium transition ${
                      distance === d
                        ? "border-[var(--rd-accent)] bg-[var(--rd-accent)] text-white"
                        : "border-[var(--rd-line)] bg-white text-[var(--rd-text)] hover:border-[var(--rd-accent)]/50"
                    }`}
                  >
                    {d === "all" ? "All races" : d === NO_RACE ? "No race yet" : d}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <button type="button" disabled={disabled || shown.length === 0} onClick={toggleShown} className="font-semibold text-[var(--rd-accent-dark)] hover:underline disabled:opacity-50">
                {allShownSelected ? `Unselect ${term || distance !== "all" ? "these" : "all"} (${shown.length})` : `Select ${term || distance !== "all" ? "these" : "all"} (${shown.length})`}
              </button>
              <span className="text-[var(--rd-mute)]" aria-live="polite">
                {selected.size} selected{limit !== undefined ? ` · ${plural(Math.max(limit - selected.size, 0), "place")} left` : ""}
              </span>
            </div>
          </div>
          <ul className="max-h-[min(45dvh,360px)] divide-y divide-[var(--rd-line)] overflow-y-auto" aria-label={label}>
            {shown.length === 0 ? <li className="px-3 py-6 text-center text-[13px] text-[var(--rd-mute)]">No runners match.</li> : null}
            {shown.map((r) => {
              const on = selected.has(r.id);
              return (
                <li key={r.id}>
                  <label className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 transition ${on ? "bg-[var(--rd-accent)]/5" : "hover:bg-[var(--rd-soft)]"}`}>
                    <input type="checkbox" checked={on} disabled={disabled} onChange={() => toggle(r.id)} className="h-4 w-4 shrink-0 accent-[var(--rd-accent)]" />
                    <Avatar name={r.name} src={r.avatarUrl} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-[var(--rd-ink)]">{r.name}</span>
                      <span className="block truncate text-[12px] text-[var(--rd-mute)]">{[r.distance, r.registrationNumber, r.email].filter(Boolean).join(" · ")}</span>
                    </span>
                    {on ? <LuCheck className="h-4 w-4 shrink-0 text-[var(--rd-accent)]" aria-hidden /> : null}
                  </label>
                </li>
              );
            })}
          </ul>
          {variant === "dropdown" ? (
            <div className="flex justify-end border-t border-[var(--rd-line)] p-2">
              <button type="button" onClick={() => setOpen(false)} className="h-9 rounded-md px-3 text-[13px] font-semibold text-[var(--rd-accent-dark)] hover:bg-[var(--rd-soft)]">
                Done
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {picked.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Selected runners">
          {chips.map((r) => (
            <span key={r.id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-[var(--rd-soft)] py-1 pl-2.5 pr-1 text-[12px] font-medium text-[var(--rd-ink)] ring-1 ring-[var(--rd-line)]">
              <span className="truncate">{r.name}</span>
              <button type="button" disabled={disabled} onClick={() => toggle(r.id)} aria-label={`Remove ${r.name}`} className="grid h-5 w-5 place-items-center rounded-full text-[var(--rd-mute)] hover:bg-white hover:text-[var(--rd-ink)]">
                <LuX className="h-3 w-3" aria-hidden />
              </button>
            </span>
          ))}
          {picked.length > CHIP_PREVIEW ? (
            <button type="button" onClick={() => setShowAllChips((v) => !v)} className="px-1 text-[12px] font-semibold text-[var(--rd-accent-dark)] hover:underline">
              {showAllChips ? "Show fewer" : `+${picked.length - CHIP_PREVIEW} more`}
            </button>
          ) : null}
          <button type="button" disabled={disabled} onClick={() => onChange(new Set())} className="px-1 text-[12px] font-medium text-[var(--rd-mute)] hover:text-[var(--rd-ink)] hover:underline">
            Clear all
          </button>
        </div>
      ) : null}

      {over ? <Alert tone="bad">Only {plural(limit ?? 0, "place")} left. Remove {selected.size - (limit ?? 0)} to continue, or ask the organisers for a higher member limit later.</Alert> : null}
    </div>
  );
}
