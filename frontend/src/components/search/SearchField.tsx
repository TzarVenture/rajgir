"use client";

import Link from "next/link";
import { SearchBox } from "./SearchBox";

const CHIPS: { title: string; href: string }[] = [
  { title: "Register as a runner", href: "/register/runner" },
  { title: "Race categories", href: "/#categories" },
  { title: "Hotels & travel", href: "/tourism" },
  { title: "Volunteer", href: "/register/volunteer" },
  { title: "How it works", href: "/how-it-works" },
  { title: "Results", href: "/results" },
];

/**
 * Big, obvious search box for landing pages. Results open right under it (same inline search as the header),
 * with one-tap shortcuts below.
 */
export function SearchField({ className = "", showChips = true }: { className?: string; showChips?: boolean }) {
  return (
    <section aria-label="Search" className={`relative z-30 mx-auto w-full max-w-2xl ${className}`}>
      <SearchBox size="hero" placeholder="What are you looking for? Races, hotels, volunteering, results…" />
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
