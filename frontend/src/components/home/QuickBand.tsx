import Link from "next/link";
import { SearchField } from "@/components/search/SearchField";
import type { RaceCategoryView } from "@/lib/raceCategory";
import { CountUp } from "./CountUp";
import { Reveal } from "./Reveal";

const STATS = [
  { value: 5000, decimals: 0, prefix: "", suffix: "+", label: "Expected runners" },
  { value: 15, decimals: 0, prefix: "₹", suffix: " L+", label: "Cash prize purse" },
  { value: 2500, decimals: 0, prefix: "", suffix: " yrs", label: "Of living heritage" },
] as const;

const CHIPS = [
  { title: "Register as a runner", href: "/how-it-works/runner" },
  { title: "Race categories", href: "/#categories" },
  { title: "Hotels & travel", href: "/tourism" },
  { title: "Volunteer", href: "/how-it-works/volunteer" },
  { title: "How it works", href: "/how-it-works" },
];

/** Search and the event's headline numbers side by side: one tight band instead of two sparse sections. */
/** `categories`: open race categories (longest first) from the database; the first stat is the longest race. */
export function QuickBand({ categories }: { categories: RaceCategoryView[] }) {
  const longest = categories[0];
  const km = longest ? parseFloat(longest.distance) : 0;
  const stats = [
    ...(longest ? [{ value: km, decimals: Number.isInteger(km) ? 0 : 1, prefix: "", suffix: " km", label: longest.title }] : []),
    ...STATS,
  ];
  return (
    <section aria-label="Search and event numbers" className="rd-wrap py-8">
      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <Reveal>
          <div className="flex h-full flex-col justify-center rounded-[16px] border border-[var(--rd-line)] bg-white p-6">
            <span className="rd-label" style={{ color: "var(--rd-accent)" }}>Find anything</span>
            <h2 className="rd-h2 mt-1">What are you looking for?</h2>
            <SearchField showChips={false} className="!mx-0 !max-w-none mt-4" />
            <ul className="mt-3 hidden flex-wrap gap-2 sm:flex" aria-label="Popular searches">
              {CHIPS.map((c) => (
                <li key={c.title}>
                  <Link href={c.href} className="rd-chip">{c.title}</Link>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>

        <Reveal index={1}>
          <div className="relative h-full overflow-hidden rounded-[16px] bg-[var(--rd-ink)] p-5 text-white sm:p-6">
            <svg viewBox="0 0 400 200" className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.12]" preserveAspectRatio="xMidYMax slice" aria-hidden>
              <path d="M0 150 L70 100 L130 135 L200 70 L270 130 L330 90 L400 125 V200 H0Z" fill="#fff" />
            </svg>
            <dl className="relative grid grid-cols-2 gap-x-4 gap-y-5 sm:gap-x-6 sm:gap-y-6">
              {stats.map((s) => (
                <div key={s.label}>
                  <dd className="whitespace-nowrap text-[26px] font-semibold leading-8 tracking-tight sm:text-[34px] sm:leading-10">
                    <CountUp value={s.value} decimals={s.decimals} prefix={s.prefix} suffix={s.suffix} />
                  </dd>
                  <span className="mt-1 block h-[2px] w-8 rounded-full bg-[var(--rd-accent)]" aria-hidden />
                  <dt className="mt-1.5 text-[12px] leading-4 text-white/65 sm:text-[13px]">{s.label}</dt>
                </div>
              ))}
            </dl>
            <p className="relative mt-5 hidden text-[12px] text-white/45 sm:block">Planned targets for 2027, to be updated with verified numbers.</p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
