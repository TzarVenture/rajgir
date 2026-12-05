"use client";

import { useEffect, useState } from "react";
import { LuSearch } from "react-icons/lu";
import { SEARCH_PLACEHOLDERS } from "@/lib/navigation/search";
import { useTypewriter } from "@/lib/useTypewriter";

/** Below this width the header uses this pill; from here up it shows the inline SearchBox (Tailwind `xl`). */
const DESKTOP_QUERY = "(min-width: 1280px)";

/**
 * The header search bar for phones and tablets: looks exactly like the desktop SearchBox (same pill, icon and
 * self-typing "Search …" text) but opens the full-screen search dialog, which suits touch screens better than a
 * drop-down under a narrow field. The typing animation is paused while the desktop field is the one on screen.
 */
export function SearchPill({ onOpen, className = "" }: { onOpen: () => void; className?: string }) {
  const [desktop, setDesktop] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const update = () => setDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const text = useTypewriter(SEARCH_PLACEHOLDERS, { paused: desktop, fallback: SEARCH_PLACEHOLDERS[0] });

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Search the Rajgir Marathon site"
      aria-haspopup="dialog"
      // 44px tall on phones (comfortable tap target), 40px in the tablet header row.
      className={`group relative flex h-11 w-full min-w-0 items-center rounded-full border border-[#DCCBA3] bg-[#FDFBF6] text-left shadow-[0_1px_2px_rgba(60,40,10,0.06)] transition-all hover:border-[#C78A12] hover:bg-white active:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C78A12] md:h-10 ${className}`}
    >
      <LuSearch className="pointer-events-none absolute left-4 h-[18px] w-[18px] shrink-0 text-[#B7791F]" aria-hidden />
      <span aria-hidden className="pointer-events-none absolute left-11 right-4 truncate text-[14px] leading-none md:text-[13.5px]">
        <span className="text-[#6B7280]">Search </span>
        <span className="font-semibold text-[#2B2417]">{text}</span>
        <span className="rj-caret ml-px inline-block h-[1.05em] w-[2px] translate-y-[3px] bg-[#C78A12]" />
      </span>
    </button>
  );
}
