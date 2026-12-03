"use client";

import { useEffect, useRef } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { usePathname } from "next/navigation";
import { LuSearch, LuX } from "react-icons/lu";
import { useSearchBox } from "@/lib/useSearchBox";
import { SearchResultsPanel } from "./SearchResultsPanel";

/**
 * Pop-up search (command palette). Same index, results and keyboard handling as the inline header field
 * (lib/useSearchBox + SearchResultsPanel), shown in a native modal <dialog>: focus is trapped, Esc and the backdrop
 * close it, and the page behind is inert. Mount it only while open so every opening starts with an empty query.
 */
export function SearchDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const s = useSearchBox(wrapRef, inputRef);
  const pathname = usePathname();
  const startPath = useRef(pathname);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    inputRef.current?.focus();
    const scrollY = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = scrollY;
    };
  }, []);

  // Navigating to another page closes the pop-up (same-page hash links are closed by onPick / Enter below).
  useEffect(() => {
    if (pathname !== startPath.current) onClose();
  }, [pathname, onClose]);

  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === "Escape") return; // the dialog's own cancel event closes it
    s.onKeyDown(event);
    if (event.key === "Enter" && s.count > 0) onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-label="Search the Rajgir Marathon site"
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-[#111827]/55 backdrop:backdrop-blur-[2px]"
    >
      <div
        className="flex h-full w-full items-start justify-center px-3 pb-3 pt-3 sm:px-4 sm:pt-[10vh]"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) dialogRef.current?.close();
        }}
      >
        <div
          ref={wrapRef}
          onKeyDown={onKeyDown}
          className="rj-search-pop flex max-h-full w-full max-w-[640px] flex-col overflow-hidden rounded-2xl border border-[#EFE6D2] bg-white shadow-[0_24px_60px_rgba(17,24,39,0.28)]"
        >
          <div className="flex items-center gap-3 border-b border-[#EFE6D2] px-4">
            <LuSearch className="h-5 w-5 shrink-0 text-[#B7791F]" aria-hidden />
            <input
              ref={inputRef}
              value={s.query}
              onChange={(e) => s.onChange(e.target.value)}
              type="text"
              role="combobox"
              aria-label="Search the Rajgir Marathon site"
              aria-expanded
              aria-controls={s.listId}
              aria-autocomplete="list"
              aria-activedescendant={s.count > 0 ? `${s.listId}-opt-${s.active}` : undefined}
              autoComplete="off"
              spellCheck={false}
              placeholder="Search races, hotels, volunteering, results…"
              className="h-14 min-w-0 flex-1 bg-transparent text-[16px] text-[#2B2417] outline-none placeholder:text-[#9A8F7C]"
            />
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close search"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F3EEE0] text-[#2B2417] transition-colors hover:bg-[#E9DFC6]"
            >
              <LuX className="h-5 w-5" aria-hidden />
            </button>
          </div>

          <div className="min-h-0 flex-1 [&_[role=listbox]]:max-h-[calc(100dvh-8rem)] sm:[&_[role=listbox]]:max-h-[min(60vh,28rem)]">
            <SearchResultsPanel id={s.listId} query={s.query} ordered={s.ordered} showPopular={s.showPopular} active={s.active} onActive={s.setActive} onPick={onClose} />
          </div>

          <div className="hidden items-center gap-4 border-t border-[#EFE6D2] bg-[#FBF8F1] px-4 py-2 text-[11px] text-charcoal-500 sm:flex">
            <span>↑↓ to move</span>
            <span>Enter to open</span>
            <span>Esc to close</span>
          </div>
        </div>
      </div>
    </dialog>
  );
}
