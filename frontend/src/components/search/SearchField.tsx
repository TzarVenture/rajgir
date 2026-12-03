"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { LuSearch } from "react-icons/lu";
import { SEARCH_PLACEHOLDERS } from "@/lib/navigation/search";
import { useTypewriter } from "@/lib/useTypewriter";
import { useRegisterSearch } from "./SearchContext";
import { SearchDialog } from "./SearchDialog";

const CHIPS: { title: string; href: string }[] = [
  { title: "Register as a runner", href: "/how-it-works/runner" },
  { title: "Race categories", href: "/#categories" },
  { title: "Hotels & travel", href: "/tourism" },
  { title: "Volunteer", href: "/how-it-works/volunteer" },
  { title: "How it works", href: "/how-it-works" },
  { title: "Results", href: "/results" },
];

/**
 * Big, obvious search for landing pages. It looks like a search field but is a button that opens the pop-up search
 * (components/search/SearchDialog), so results never fight the layout. The header keeps its inline SearchBox.
 * Ctrl/Cmd+K opens the pop-up when no header field is visible.
 */
export function SearchField({ className = "", showChips = true }: { className?: string; showChips?: boolean }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const text = useTypewriter(SEARCH_PLACEHOLDERS, { paused: open, fallback: SEARCH_PLACEHOLDERS[0] });
  const close = useCallback(() => {
    setOpen(false);
    btnRef.current?.focus({ preventScroll: true });
  }, []);

  useRegisterSearch(() => {
    const el = btnRef.current;
    if (!el || el.offsetParent === null) return false;
    setOpen(true);
    return true;
  });

  return (
    <section aria-label="Search" className={`relative mx-auto w-full max-w-2xl ${className}`}>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label="Search the Rajgir Marathon site"
        className="group flex h-14 w-full items-center gap-3 rounded-full border border-[#E3D5B4] bg-[#FDFBF6] px-5 text-left shadow-[0_4px_16px_rgba(17,24,39,0.08)] transition-all hover:border-[#C78A12] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <LuSearch className="h-5 w-5 shrink-0 text-[#B7791F]" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-[15px] text-[#9A8F7C]" aria-hidden>
          Search <span className="font-semibold text-[#2B2417]">{text}</span>
          <span className="rj-caret ml-px inline-block h-[1.05em] w-[2px] translate-y-[3px] bg-[#C78A12]" />
        </span>
      </button>
      {open ? <SearchDialog onClose={close} /> : null}
      {showChips ? (
        <ul className="mt-3 flex flex-wrap justify-center gap-2" aria-label="Popular searches">
          {CHIPS.map((c) => (
            <li key={c.href + c.title}>
              <Link href={c.href} className="inline-block rounded-full border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#374151] hover:border-[#C78A12] hover:text-[#7A4F05]">
                {c.title}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
