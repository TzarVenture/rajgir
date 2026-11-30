"use client";

import { useRef } from "react";
import { LuSearch, LuX } from "react-icons/lu";
import { SEARCH_PLACEHOLDERS } from "@/lib/navigation/search";
import { useSearchBox } from "@/lib/useSearchBox";
import { useTypewriter } from "@/lib/useTypewriter";
import { useRegisterSearch } from "./SearchContext";
import { SearchResultsPanel } from "./SearchResultsPanel";

const FULL_PLACEHOLDER = "Search races, hotels, volunteer, results, my bib…";

/**
 * Inline search: a real input whose results open directly under it (no modal). `typing` makes the empty placeholder
 * type itself out; `size="hero"` is the large landing field. `shortcut` makes Ctrl/Cmd+K and "open search" focus this one.
 */
export function SearchBox({
  size = "header",
  typing = false,
  shortcut = false,
  autoFocus = false,
  placeholder = FULL_PLACEHOLDER,
  className = "",
}: {
  size?: "header" | "hero";
  typing?: boolean;
  shortcut?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const s = useSearchBox(wrapRef, inputRef);
  const showOverlay = typing && s.query === "" && !s.open;
  const text = useTypewriter(SEARCH_PLACEHOLDERS, { paused: !showOverlay, fallback: SEARCH_PLACEHOLDERS[0] });

  useRegisterSearch(() => {
    if (!shortcut) return false;
    const el = inputRef.current;
    if (!el || el.offsetParent === null) return false;
    el.focus();
    s.setOpen(true);
    return true;
  });

  const hero = size === "hero";
  const activeId = s.open && s.count > 0 ? `${s.listId}-opt-${s.active}` : undefined;

  return (
    <div ref={wrapRef} className={`relative w-full ${className}`} onKeyDown={s.onKeyDown}
      onBlur={(e) => {
        // Focus moved somewhere outside this field (another field, Tab, programmatic focus): close the list.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) s.close();
      }}
    >
      <div
        className={`group relative flex w-full items-center rounded-full border bg-[#FDFBF6] transition-all ${
          hero ? "h-14 shadow-[0_4px_16px_rgba(17,24,39,0.08)]" : "h-11 shadow-[0_1px_2px_rgba(60,40,10,0.05)]"
        } ${s.open ? "border-[#C78A12] bg-white" : "border-[#E3D5B4] hover:border-[#C78A12] hover:bg-white"}`}
      >
        <LuSearch className={`pointer-events-none absolute left-4 shrink-0 text-[#B7791F] ${hero ? "h-5 w-5" : "h-[18px] w-[18px]"}`} aria-hidden />
        <input
          ref={inputRef}
          value={s.query}
          onChange={(e) => s.onChange(e.target.value)}
          onFocus={() => s.setOpen(true)}
          onClick={() => s.setOpen(true)}
          autoFocus={autoFocus}
          type="text"
          role="combobox"
          aria-label="Search the Rajgir Marathon site"
          aria-expanded={s.open}
          aria-controls={s.listId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          autoComplete="off"
          spellCheck={false}
          placeholder={showOverlay ? "" : placeholder}
          className={`h-full w-full rounded-full bg-transparent pr-11 text-[#2B2417] outline-none placeholder:text-[#9A8F7C] ${hero ? "pl-12 text-[15px]" : "pl-11 text-sm"}`}
        />
        {showOverlay ? (
          <span aria-hidden className={`pointer-events-none absolute truncate text-sm text-[#6B7280] ${hero ? "left-12 right-12" : "left-11 right-11"}`}>
            <span className="text-[#9A8F7C]">Search </span>
            <span className="font-semibold text-[#2B2417]">{text}</span>
            <span className="rj-caret ml-px inline-block h-[1.05em] w-[2px] translate-y-[3px] bg-[#C78A12]" />
          </span>
        ) : null}
        {s.query ? (
          <button type="button" onClick={s.clear} aria-label="Clear search" className="absolute right-3 flex h-7 w-7 items-center justify-center rounded-full text-[#6B7280] hover:bg-[#F3EEE0] hover:text-[#2B2417]">
            <LuX className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
      </div>

      {s.open ? (
        <div
          onMouseDown={(e) => e.preventDefault()} /* keep the input focused while clicking inside the list (scrollbar, padding) */
          className="rj-search-pop absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-[#EFE6D2] bg-white shadow-[0_8px_24px_rgba(60,40,10,0.10)]">
          <SearchResultsPanel id={s.listId} query={s.query} ordered={s.ordered} showPopular={s.showPopular} active={s.active} onActive={s.setActive} onPick={s.close} />
          <div className="hidden items-center gap-4 border-t border-[#EFE6D2] bg-[#FBF8F1] px-4 py-2 text-[11px] text-charcoal-500 sm:flex">
            <span>↑↓ to move</span>
            <span>Enter to open</span>
            <span>Esc to close</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
