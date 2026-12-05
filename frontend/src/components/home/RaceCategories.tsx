"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { LuArrowRight, LuCheck } from "react-icons/lu";

import { formatClock, formatCutoff, formatINR } from "@/lib/event";
import { registerHref, type RaceCategoryView } from "@/lib/raceCategory";
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";

/**
 * Optional storytelling copy for the original races, keyed by kilometres. Everything factual on the
 * card (which races exist, title, fee, minimum age, start, cut-off, places left) comes from the
 * race_categories table via the `categories` prop; a category without copy here gets neutral text.
 */
const STORY: Record<string, { description: string; terrain: string; perks: string[] }> = {
  "42.2": {
    description: "The complete historic circuit through Rajgir's five sacred hills and ancient Magadha fortifications.",
    terrain: "Rolling valley & hill roads",
    perks: ["RFID bib timing chip & live SMS splits", "Technical dry-fit running jersey", "Commemorative alloy finisher medal"],
  },
  "21.1": {
    description: "A fast, scenic route connecting Vishwa Shanti Stupa and the ancient 2,500-year Cyclopean Wall.",
    terrain: "Gentle incline circuit",
    perks: ["RFID bib timing chip with split mats", "Technical dry-fit running jersey", "Bespoke Stupa finisher medal"],
  },
  "10": {
    description: "A high-energy competitive run through pristine forested trails and revered valley heritage sites.",
    terrain: "Scenic forest foothills",
    perks: ["RFID bib timing chip & finish timing", "Exclusive finisher souvenir medal", "Dry-fit technical running tee"],
  },
  "5": {
    description: "A celebration of health, culture, and community for runners, youth, and families of all levels.",
    terrain: "Flat & fast scenic circuit",
    perks: ["Commemorative heritage finisher souvenir", "Official Rajgir Marathon event T-shirt", "Hydration & energy refreshments"],
  },
  "3": {
    description: "A joyful, untimed run for young runners and their families. Come as a team and finish together.",
    terrain: "Short, flat family route",
    perks: ["Untimed, relaxed pace", "Run together as a family", "Event T-shirt and fun-run medal"],
  },
};

function storyFor(c: RaceCategoryView) {
  const known = STORY[String(parseFloat(c.distance))];
  if (known) return known;
  return {
    description: `${c.title}: ${c.distance} through Rajgir's scenic heritage circuit.`,
    terrain: c.elevation,
    perks: c.inclusions.slice(0, 3),
  };
}

const NUMBER_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

/** Time each race stays on screen while the section plays by itself. */
const AUTOPLAY_MS = 4500;
/** After the visitor picks a race themselves, autoplay waits this long before carrying on. */
const HOLD_MS = 12000;

/**
 * Race categories: a distance track (pick a stop, the runner dot moves there) and one detail card
 * with a distance ring. `categories` are the open categories from the database, loaded on the server.
 */
export function RaceCategories({ categories, available }: { categories: RaceCategoryView[]; available: boolean }) {
  // Shortest first along the track, like walking the course outwards.
  const slides = [...categories].sort((a, b) => a.ops.distanceKm - b.ops.distanceKm);
  // Open on the first race that can be booked now.
  const [active, setActive] = useState(() => Math.max(0, slides.findIndex((s) => s.bookable)));
  const sectionRef = useRef<HTMLElement>(null);
  const hover = useRef(false);
  const focused = useRef(false);
  const visible = useRef(false);
  const holdUntil = useRef(0);

  // Autoplay: step to the next distance every few seconds. It stands still while the visitor hovers or focuses the
  // card, for a while after they pick one, when the section is off screen, when the tab is hidden, and under reduced motion.
  useEffect(() => {
    const node = sectionRef.current;
    if (!node || slides.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([entry]) => {
      visible.current = entry.isIntersecting;
    }, { threshold: 0.35 });
    io.observe(node);
    const id = window.setInterval(() => {
      if (!visible.current || hover.current || focused.current || document.hidden || Date.now() < holdUntil.current) return;
      setActive((a) => (a + 1) % slides.length);
    }, AUTOPLAY_MS);
    return () => {
      io.disconnect();
      window.clearInterval(id);
    };
  }, [slides.length]);

  const choose = useCallback((n: number) => {
    holdUntil.current = Date.now() + HOLD_MS;
    setActive(n);
  }, []);

  const count = slides.length;
  const heading = (
    <div id="categories-heading">
      <SectionHeading
        eyebrow="Find your distance"
        title={count ? `${NUMBER_WORDS[count] ?? count} race${count === 1 ? "" : "s"}, one weekend` : "Race categories"}
        subtitle={
          count > 1
            ? `Pick a stop on the course. From the ${slides[0].distance} to the ${slides[count - 1].distance}.`
            : "Race categories for the Rajgir Marathon."
        }
      />
    </div>
  );

  if (count === 0) {
    return (
      <section id="categories" className="rd-section scroll-mt-24" aria-labelledby="categories-heading">
        <div className="rd-wrap">
          {heading}
          <p className="rounded-[16px] border border-[var(--rd-line)] bg-white p-6 text-center text-[14px]">
            {available
              ? "Race categories will be announced soon. Check back shortly."
              : "Race categories could not be loaded right now. Please refresh the page in a moment."}
          </p>
        </div>
      </section>
    );
  }

  const pos = active < count ? active : 0;
  const c = slides[pos];
  const story = storyFor(c);
  const accent = c.ops.bibColor;
  const maxKm = Math.max(...slides.map((s) => s.ops.distanceKm));
  const pct = Math.min(100, (c.ops.distanceKm / maxKm) * 100);
  const trackInsetPct = count > 1 ? 50 / count : 10;
  const trackSpanPct = count > 1 ? 100 - trackInsetPct * 2 : 0;
  const lowStock = c.bookable && c.spotsLeft <= Math.max(25, Math.round(c.capacity * 0.05));

  const onKey = (e: React.KeyboardEvent, p: number) => {
    const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const n = (p + dir + count) % count;
    choose(n);
    document.getElementById(`cat-tab-${n}`)?.focus();
  };

  return (
    <section ref={sectionRef} id="categories" className="rd-section scroll-mt-24" aria-labelledby="categories-heading">
      <div className="rd-wrap">
        {heading}

        <Reveal>
          <div
            className="rounded-[16px] border border-[var(--rd-line)] bg-white px-4 pb-6 pt-8 sm:px-10"
            onMouseEnter={() => { hover.current = true; }}
            onMouseLeave={() => { hover.current = false; }}
            onFocus={() => { focused.current = true; }}
            onBlur={() => { focused.current = false; }}
          >
            <div role="tablist" aria-label="Race distance" className="relative mx-auto max-w-[760px]">
              <span className="absolute top-6 h-[3px] -translate-y-1/2 rounded-full bg-[var(--rd-line)]" style={{ left: `${trackInsetPct}%`, right: `${trackInsetPct}%` }} aria-hidden />
              <span className="absolute top-6 h-[3px] -translate-y-1/2 rounded-full transition-all duration-700 ease-out" style={{ left: `${trackInsetPct}%`, width: `${count > 1 ? (pos / (count - 1)) * trackSpanPct : 0}%`, background: accent }} aria-hidden />
              <div className="relative grid" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
                {slides.map((k, p) => {
                  const on = p === pos;
                  const done = p <= pos;
                  const col = k.ops.bibColor;
                  return (
                    <button key={k.id} id={`cat-tab-${p}`} role="tab" type="button" aria-selected={on} aria-controls="cat-panel" tabIndex={on ? 0 : -1} onClick={() => choose(p)} onKeyDown={(e) => onKey(e, p)} className="group flex flex-col items-center gap-2">
                      <span className="relative flex h-12 w-12 items-center justify-center">
                        {on ? <span className="rda-ripple absolute inset-0 rounded-full" style={{ background: col }} aria-hidden /> : null}
                        <span className="relative flex items-center justify-center rounded-full border-2 text-[13px] font-semibold transition-all duration-300 group-hover:scale-105" style={{ width: on ? 48 : 36, height: on ? 48 : 36, borderColor: done ? col : "var(--rd-line)", background: on ? col : "#fff", color: on ? "#fff" : "var(--rd-ink)" }}>
                          {k.distance.replace(/\s*KM$/i, "")}
                        </span>
                      </span>
                      <span className={`max-w-[120px] text-center text-[11.5px] font-medium leading-4 sm:text-[12.5px] ${on ? "text-[var(--rd-ink)]" : "text-[var(--rd-mute)]"}`}>{k.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div id="cat-panel" role="tabpanel" aria-labelledby={`cat-tab-${pos}`} className="mt-8 grid gap-6 border-t border-[var(--rd-line)] pt-6 md:grid-cols-[auto_1fr_1fr] md:items-center md:gap-8">
              <div key={`r-${c.id}`} className="relative mx-auto h-36 w-36">
                <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
                  <circle cx="50" cy="50" r="42" fill="none" stroke="var(--rd-line)" strokeWidth="8" />
                  <circle cx="50" cy="50" r="42" fill="none" stroke={accent} strokeWidth="8" strokeLinecap="round" pathLength={100} strokeDasharray="100" className="rda-ringdraw" style={{ ["--len" as string]: 100, ["--off" as string]: 100 - pct } as React.CSSProperties} />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-[34px] font-semibold leading-9 tracking-tight text-[var(--rd-ink)]">{c.distance.replace(/\s*KM$/i, "")}</span>
                  <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--rd-mute)]">km</span>
                </div>
              </div>

              <div key={`t-${c.id}`} className="rda-slide" style={{ "--i": 0 } as React.CSSProperties}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full px-2.5 py-0.5 text-[12px] font-medium" style={{ background: `${accent}1a`, color: accent }}>{c.badge}</span>
                  {c.unavailableLabel ? (
                    <span className="rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-[12px] font-medium text-[#B91C1C]">{c.unavailableLabel}</span>
                  ) : lowStock ? (
                    <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[12px] font-medium text-[#92400E]">Only {c.spotsLeft} places left</span>
                  ) : null}
                </div>
                <h3 className="mt-2 text-[22px] font-semibold leading-7 tracking-tight text-[var(--rd-ink)]">{c.title}</h3>
                <p className="mt-1 text-[14px] leading-6">{story.description}</p>
                <dl className="mt-4 grid grid-cols-4 gap-3">
                  {[
                    ["Start", formatClock(c.startTime)],
                    ["Cut-off", formatCutoff(c.cutoffMinutes)],
                    ["Age", `${c.minAge}+`],
                    ["Fee", formatINR(c.fee)],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="rd-label">{k}</dt>
                      <dd className="text-[15px] font-semibold text-[var(--rd-ink)]">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div key={`p-${c.id}`} className="rda-slide" style={{ "--i": 1 } as React.CSSProperties}>
                <ul className="space-y-2">
                  {[`Open to runners aged ${c.minAge}+ on race day`, ...story.perks].slice(0, 4).map((p) => (
                    <li key={p} className="flex items-start gap-2.5 text-[13.5px] leading-5">
                      <LuCheck className="mt-0.5 h-4 w-4 shrink-0" style={{ color: accent }} aria-hidden />
                      {p}
                    </li>
                  ))}
                </ul>
                {!c.bookable ? (
                  <>
                    <p className="mt-5 text-[13.5px] font-medium text-[var(--rd-mute)]">
                      {c.registrationState === "NOT_YET_OPEN"
                        ? `Registration for this race ${c.unavailableLabel?.toLowerCase()}.`
                        : c.registrationState === "CLOSED"
                          ? "Registration for this race has closed."
                          : "This race is full."}{" "}
                      Sign up now and choose your race from your runner portal.
                    </p>
                    <Link href={registerHref(c)} className="rd-btn mt-3">
                      Register, choose race later <LuArrowRight aria-hidden />
                    </Link>
                  </>
                ) : (
                  <Link href={`/register/runner?distance=${encodeURIComponent(c.distance)}`} className="rd-btn rd-btn-primary mt-5" style={{ background: accent }}>
                    Register for {c.distance.replace(/\s*KM$/i, "K")} <LuArrowRight aria-hidden />
                  </Link>
                )}
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
