"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { LuArrowRight, LuCheck, LuMapPin } from "react-icons/lu";

import { formatClock, formatCutoff, formatINR } from "@/lib/event";
import { registerHref, type RaceCategoryView } from "@/lib/raceCategory";
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";

function fallbackPhotoFor(km: number): string {
  if (km >= 30) return "/images/home/hero-scene.jpg";
  if (km >= 18) return "/images/home/tile-valley.jpg";
  if (km >= 9) return "/images/home/tile-runners.jpg";
  if (km >= 4) return "/images/home/tile-heritage.jpg";
  return "/images/why_family_experience.png";
}

function storyFor(c: RaceCategoryView) {
  const perks = Array.isArray(c.perks) && c.perks.length > 0 ? c.perks : c.inclusions.slice(0, 3);
  const fallbackPhoto = fallbackPhotoFor(c.ops.distanceKm);
  return {
    description: c.description?.trim() || `${c.title}: ${c.distance} through Rajgir's scenic heritage circuit.`,
    terrain: c.terrain?.trim() || c.elevation,
    perks,
    photo: c.imageUrl?.trim() || fallbackPhoto,
    fallbackPhoto,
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

            <div id="cat-panel" role="tabpanel" aria-labelledby={`cat-tab-${pos}`} className="mt-8 grid gap-6 border-t border-[var(--rd-line)] pt-6 md:grid-cols-[260px_1fr_1fr] md:items-center md:gap-8 lg:grid-cols-[300px_1fr_1fr]">
              <div key={`r-${c.id}`} className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[var(--rd-surface)] shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={story.photo}
                  alt={`${c.title} (${c.distance})`}
                  onError={(e) => {
                    if (e.currentTarget.src !== new URL(story.fallbackPhoto, window.location.origin).href) {
                      e.currentTarget.src = story.fallbackPhoto;
                    }
                  }}
                  className="h-full w-full object-cover transition-transform duration-700 ease-out hover:scale-105"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                <div className="absolute inset-x-4 bottom-3.5 flex items-end justify-between gap-2 text-white">
                  <div>
                    <p className="text-[26px] font-semibold leading-none tracking-tight">{c.distance}</p>
                    <p className="mt-1 text-[12px] font-medium text-white/85">{c.isTimed ? "Chip-timed race" : "Community run"}</p>
                  </div>
                  <span
                    className="inline-flex h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white/80"
                    style={{ backgroundColor: accent }}
                    aria-hidden
                  />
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
                {c.location ? (
                  <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] leading-5">
                    <LuMapPin className="h-4 w-4 shrink-0" style={{ color: accent }} aria-hidden />
                    <span>Starts at {c.location.name?.trim() || "the race start"}</span>
                    <a
                      href={c.location.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold underline underline-offset-2"
                      style={{ color: accent }}
                      aria-label={`Get directions to ${c.location.name?.trim() || "the race start"} in Google Maps (opens in a new tab)`}
                    >
                      Get directions
                    </a>
                  </p>
                ) : null}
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
