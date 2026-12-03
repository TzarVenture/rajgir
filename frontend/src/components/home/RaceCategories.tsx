"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { LuArrowRight, LuCheck } from "react-icons/lu";

import { CATEGORY_OPS, formatClock, formatCutoff, formatINR } from "@/lib/event";
import { raceCategories as registrationCategories } from "@/lib/schemas/runnerRegistration";
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";

interface Card {
  distance: string;
  name: string;
  badge: string;
  badgeClass: string;
  description: string;
  terrain: string;
  perks: string[];
  featured?: boolean;
}

const CARDS: Card[] = [
  {
    distance: "42.2 KM",
    name: "Full Heritage Marathon",
    badge: "Flagship Race",
    badgeClass: "bg-[#E31B23] text-white",
    description: "The complete historic circuit through Rajgir's five sacred hills and ancient Magadha fortifications.",
    terrain: "Rolling valley & hill roads",
    perks: ["RFID bib timing chip & live SMS splits", "Technical dry-fit running jersey", "Commemorative alloy finisher medal"],
  },
  {
    distance: "21.1 KM",
    name: "Half Marathon",
    badge: "Most Popular",
    badgeClass: "bg-[#F5A623] text-neutral-900",
    description: "A fast, scenic route connecting Vishwa Shanti Stupa and the ancient 2,500-year Cyclopean Wall.",
    terrain: "Gentle incline circuit",
    perks: ["RFID bib timing chip with split mats", "Technical dry-fit running jersey", "Bespoke Stupa finisher medal"],
    featured: true,
  },
  {
    distance: "10 KM",
    name: "Rajgir Hill Challenge",
    badge: "Timed Challenge",
    badgeClass: "bg-[#111827] text-white",
    description: "A high-energy competitive run through pristine forested trails and revered valley heritage sites.",
    terrain: "Scenic forest foothills",
    perks: ["RFID bib timing chip & finish timing", "Exclusive finisher souvenir medal", "Dry-fit technical running tee"],
  },
  {
    distance: "5 KM",
    name: "Heritage Dream Run",
    badge: "Community & Family",
    badgeClass: "bg-emerald-600 text-white",
    description: "A celebration of health, culture, and community for runners, youth, and families of all levels.",
    terrain: "Flat & fast scenic circuit",
    perks: ["Commemorative heritage finisher souvenir", "Official Rajgir Marathon event T-shirt", "Hydration & energy refreshments"],
  },
  {
    distance: "3 KM",
    name: "Family & Kids Fun Run",
    badge: "Kids & Family",
    badgeClass: "bg-[#7C3AED] text-white",
    description: "A joyful, untimed run for young runners and their families. Come as a team and finish together.",
    terrain: "Short, flat family route",
    perks: ["Open to young runners from age 5", "Untimed, relaxed pace", "Run together as a family"],
  },
];

/** Shortest to longest reads left to right along the track (indexes into CARDS). */
const order = [4, 3, 2, 1, 0];
const SHORT = ["Marathon", "Half", "Hill challenge", "Dream run", "Kids run"];

/** Time each race stays on screen while the section plays by itself. */
const AUTOPLAY_MS = 4500;
/** After the visitor picks a race themselves, autoplay waits this long before carrying on. */
const HOLD_MS = 12000;

/** Race categories: a distance track (pick a stop, the runner dot moves there) and one detail card with a distance ring. */
export function RaceCategories() {
  const [active, setActive] = useState(order[0]);
  const sectionRef = useRef<HTMLElement>(null);
  const hover = useRef(false);
  const focused = useRef(false);
  const visible = useRef(false);
  const holdUntil = useRef(0);

  // Autoplay: step to the next distance every few seconds. It stands still while the visitor hovers or focuses the
  // card, for a while after they pick one, when the section is off screen, when the tab is hidden, and under reduced motion.
  useEffect(() => {
    const node = sectionRef.current;
    if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([entry]) => {
      visible.current = entry.isIntersecting;
    }, { threshold: 0.35 });
    io.observe(node);
    const id = window.setInterval(() => {
      if (!visible.current || hover.current || focused.current || document.hidden || Date.now() < holdUntil.current) return;
      setActive((a) => order[(order.indexOf(a) + 1) % order.length]);
    }, AUTOPLAY_MS);
    return () => {
      io.disconnect();
      window.clearInterval(id);
    };
  }, []);

  const choose = useCallback((n: number) => {
    holdUntil.current = Date.now() + HOLD_MS;
    setActive(n);
  }, []);
  const c = CARDS[active];
  const ops = CATEGORY_OPS.find((o) => o.distance === c.distance);
  const reg = registrationCategories.find((r) => r.distance === c.distance);
  const accent = ops?.bibColor ?? "#E31B23";
  const pos = order.indexOf(active);
  const km = ops?.distanceKm ?? 0;
  const pct = Math.min(100, (km / 42.195) * 100);

  const onKey = (e: React.KeyboardEvent, p: number) => {
    const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const n = order[(p + dir + order.length) % order.length];
    choose(n);
    document.getElementById(`cat-tab-${n}`)?.focus();
  };

  return (
    <section ref={sectionRef} id="categories" className="rd-section scroll-mt-24" aria-labelledby="categories-heading">
      <div className="rd-wrap">
        <div id="categories-heading">
          <SectionHeading eyebrow="Find your distance" title="Five races, one weekend" subtitle="Pick a stop on the course. From a family 3K to the full marathon." />
        </div>

        <Reveal>
          <div
            className="rounded-[16px] border border-[var(--rd-line)] bg-white px-4 pb-6 pt-8 sm:px-10"
            onMouseEnter={() => { hover.current = true; }}
            onMouseLeave={() => { hover.current = false; }}
            onFocus={() => { focused.current = true; }}
            onBlur={() => { focused.current = false; }}
          >
            <div role="tablist" aria-label="Race distance" className="relative mx-auto max-w-[760px]">
              <span className="absolute left-[10%] right-[10%] top-6 h-[3px] -translate-y-1/2 rounded-full bg-[var(--rd-line)]" aria-hidden />
              <span className="absolute left-[10%] top-6 h-[3px] -translate-y-1/2 rounded-full transition-all duration-700 ease-out" style={{ width: `${(pos / (order.length - 1)) * 80}%`, background: accent }} aria-hidden />
              <div className="relative grid grid-cols-5">
                {order.map((n, p) => {
                  const k = CARDS[n];
                  const on = n === active;
                  const done = p <= pos;
                  const col = CATEGORY_OPS.find((o) => o.distance === k.distance)?.bibColor ?? "#E31B23";
                  return (
                    <button key={k.distance} id={`cat-tab-${n}`} role="tab" type="button" aria-selected={on} aria-controls="cat-panel" tabIndex={on ? 0 : -1} onClick={() => choose(n)} onKeyDown={(e) => onKey(e, p)} className="group flex flex-col items-center gap-2">
                      <span className="relative flex h-12 w-12 items-center justify-center">
                        {on ? <span className="rda-ripple absolute inset-0 rounded-full" style={{ background: col }} aria-hidden /> : null}
                        <span className="relative flex items-center justify-center rounded-full border-2 text-[13px] font-semibold transition-all duration-300 group-hover:scale-105" style={{ width: on ? 48 : 36, height: on ? 48 : 36, borderColor: done ? col : "var(--rd-line)", background: on ? col : "#fff", color: on ? "#fff" : "var(--rd-ink)" }}>
                          {k.distance.replace(" KM", "")}
                        </span>
                      </span>
                      <span className={`text-[11.5px] font-medium leading-4 sm:text-[12.5px] ${on ? "text-[var(--rd-ink)]" : "text-[var(--rd-mute)]"}`}>{SHORT[n]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div id="cat-panel" role="tabpanel" aria-labelledby={`cat-tab-${active}`} className="mt-8 grid gap-6 border-t border-[var(--rd-line)] pt-6 md:grid-cols-[auto_1fr_1fr] md:items-center md:gap-8">
              <div key={`r-${c.distance}`} className="relative mx-auto h-36 w-36">
                <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
                  <circle cx="50" cy="50" r="42" fill="none" stroke="var(--rd-line)" strokeWidth="8" />
                  <circle cx="50" cy="50" r="42" fill="none" stroke={accent} strokeWidth="8" strokeLinecap="round" pathLength={100} strokeDasharray="100" className="rda-ringdraw" style={{ ["--len" as string]: 100, ["--off" as string]: 100 - pct } as React.CSSProperties} />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-[34px] font-semibold leading-9 tracking-tight text-[var(--rd-ink)]">{c.distance.replace(" KM", "")}</span>
                  <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--rd-mute)]">km</span>
                </div>
              </div>

              <div key={`t-${c.distance}`} className="rda-slide" style={{ "--i": 0 } as React.CSSProperties}>
                <span className="rounded-full px-2.5 py-0.5 text-[12px] font-medium" style={{ background: `${accent}1a`, color: accent }}>{c.badge}</span>
                <h3 className="mt-2 text-[22px] font-semibold leading-7 tracking-tight text-[var(--rd-ink)]">{c.name}</h3>
                <p className="mt-1 text-[14px] leading-6">{c.description}</p>
                <dl className="mt-4 grid grid-cols-4 gap-3">
                  {[
                    ["Start", ops ? formatClock(ops.startTime) : "-"],
                    ["Cut-off", ops ? formatCutoff(ops.cutoffMinutes) : "-"],
                    ["Age", reg ? `${reg.minAge}+` : "-"],
                    ["Fee", reg ? formatINR(reg.fee) : "-"],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="rd-label">{k}</dt>
                      <dd className="text-[15px] font-semibold text-[var(--rd-ink)]">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div key={`p-${c.distance}`} className="rda-slide" style={{ "--i": 1 } as React.CSSProperties}>
                <ul className="space-y-2">
                  {c.perks.map((p) => (
                    <li key={p} className="flex items-start gap-2.5 text-[13.5px] leading-5">
                      <LuCheck className="mt-0.5 h-4 w-4 shrink-0" style={{ color: accent }} aria-hidden />
                      {p}
                    </li>
                  ))}
                </ul>
                <Link href="/how-it-works/runner" className="rd-btn rd-btn-primary mt-5" style={{ background: accent }}>
                  How to register for {c.distance.replace(" KM", "K")} <LuArrowRight aria-hidden />
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
