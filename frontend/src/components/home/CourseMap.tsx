"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LuArrowRight, LuCircleCheck, LuFlag, LuLandmark, LuMountain, LuTriangleAlert } from "react-icons/lu";
import { formatClock, formatCutoff } from "@/lib/event";
import type { RaceCategoryView } from "@/lib/raceCategory";
import { LANDMARKS, arrivalClock, cutoffPace, elevationAt, formatDuration, formatPace, timeAt } from "@/lib/home/course";
import { prefersReducedMotion, useInView } from "@/lib/useInView";
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";

const label = (d: string) => d.replace(/\s*KM$/i, "K");
/** Placeholder while no category is open (the section is then not rendered). */
const EMPTY_OPS = { distance: "", startTime: "06:00", cutoffMinutes: 1, timed: false, distanceKm: 1, checkpoints: [], bibColor: "#E31B23", bibInk: "#FFFFFF", planWeeks: 4, peakWeeklyKm: 12, peakLongRunKm: 4 };
const SPOT_ICON = [LuFlag, LuLandmark, LuMountain];
const l0 = (name: string) => LANDMARKS.find((l) => l.label === name) ?? LANDMARKS[0];
const PRESETS = [
  { name: "Easy", pace: 450 },
  { name: "Steady", pace: 360 },
  { name: "Fast", pace: 300 },
];

/** y position (0..100, percent of the chart height) of the illustrative elevation line at x (0..1). */
const yAt = (x: number) => 100 - 10 - elevationAt(x) * 62;

function profilePath(): string {
  const steps = 90;
  let d = "M 0 100";
  for (let i = 0; i <= steps; i++) d += ` L ${((i / steps) * 1000).toFixed(1)} ${yAt(i / steps).toFixed(2)}`;
  return `${d} L 1000 100 Z`;
}
function profileLine(): string {
  const steps = 90;
  let d = "";
  for (let i = 0; i <= steps; i++) d += `${i ? " L" : "M"} ${((i / steps) * 1000).toFixed(1)} ${yAt(i / steps).toFixed(2)}`;
  return d;
}

const AREA = profilePath();
const LINE = profileLine();

/**
 * "The heritage course" as a race planner: pick a distance and a pace, see the finish time, the time you reach each
 * timing checkpoint, and whether you beat the cut-off. A runner marker replays the race at that pace (elapsed time and
 * km counting up) while the section is on screen. Times come from the pace and the official distances, start times
 * and cut-offs; the elevation line is an illustration (the certified course map comes later).
 */
export function CourseMap({ categories }: { categories: RaceCategoryView[] }) {
  // Race-day details of each open category (from the database), longest first.
  const allOps = categories.map((c) => c.ops);
  const FULL_KM = Math.max(1, ...allOps.map((o) => o.distanceKm));
  const [selected, setSelected] = useState(0);
  const [pace, setPace] = useState(360);
  const ops = allOps[Math.min(selected, Math.max(0, allOps.length - 1))] ?? EMPTY_OPS;
  const km = ops.distanceKm;
  const total = timeAt(km, pace);
  const cut = ops.cutoffMinutes * 60;
  const inside = total <= cut;
  const slowest = cutoffPace(km, ops.cutoffMinutes);

  const { ref: chartRef, visible } = useInView<HTMLDivElement>({ threshold: 0.3, once: false });
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    // Read after mount so server and browser HTML match (the preference is browser-only).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReduced(prefersReducedMotion());
  }, []);

  const runnerRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLSpanElement>(null);
  const progressRef = useRef<SVGRectElement>(null);

  // The runner replays the race at the chosen pace, only while the chart is on screen.
  useEffect(() => {
    const runner = runnerRef.current;
    const readout = readoutRef.current;
    const progress = progressRef.current;
    if (!runner || !readout || !progress) return;
    const place = (p: number) => {
      runner.style.left = `${p * 100}%`;
      runner.style.top = `${yAt(p)}%`;
      progress.setAttribute("width", String(p * 1000));
      readout.textContent = `${(p * km).toFixed(1)} km · ${formatDuration(p * total)}`;
    };
    if (reduced || !visible) {
      place(reduced ? 1 : 0);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const loop = 11000;
    const run = 9000;
    const tick = (now: number) => {
      const t = (now - start) % loop;
      const lin = Math.min(1, t / run);
      place(lin < 0.5 ? 2 * lin * lin : 1 - Math.pow(-2 * lin + 2, 2) / 2);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [visible, reduced, km, total]);

  const stops = ops.checkpoints.filter((c) => c.km < km - 0.3);
  const marks = LANDMARKS.slice(1).map((l) => ({ ...l, km: l.f * FULL_KM })).filter((l) => l.km < km - 1);

  if (allOps.length === 0) return null;

  return (
    <section id="course" className="rd-section scroll-mt-24" aria-labelledby="course-heading">
      <div className="rd-wrap">
        <div id="course-heading">
          <SectionHeading eyebrow="Plan your race" title="The heritage course" subtitle="Pick a distance and your pace to see your splits and finish time. Every distance starts and finishes at the Vishwa Shanti Stupa." />
        </div>

        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Choose a distance">
          {allOps.map((c, i) => (
            <button
              key={c.distance}
              type="button"
              onClick={() => setSelected(i)}
              aria-pressed={selected === i}
              className={`h-9 rounded-full border px-4 text-[14px] font-medium transition-colors ${selected === i ? "border-transparent bg-[var(--rd-ink)] text-white" : "border-[var(--rd-line)] bg-white text-[var(--rd-text)] hover:border-[#c9c9d1]"}`}
            >
              {label(c.distance)}
            </button>
          ))}
        </div>

        <Reveal>
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="rd-card flex flex-col p-4 sm:p-6 lg:col-span-8">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[15px] font-semibold text-[var(--rd-ink)]">
                  {ops.distance.replace(/\s*KM$/i, "")} km <span className="font-normal text-[var(--rd-mute)]">· {ops.timed ? "timed, RFID chip" : "untimed community run"}</span>
                </p>
                <span className="text-[11px] text-[var(--rd-mute)]">Illustrative profile</span>
              </div>

              <div ref={chartRef} className="relative mt-4 min-h-[200px] w-full flex-1 sm:min-h-[240px]">
                <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
                  <defs>
                    <linearGradient id="course-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor={ops.bibColor} stopOpacity="0.28" />
                      <stop offset="1" stopColor={ops.bibColor} stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  <clipPath id="course-covered">
                    <rect ref={progressRef} x="0" y="0" width="0" height="100" />
                  </clipPath>
                  <path d={AREA} fill="url(#course-fill)" />
                  <path d={LINE} fill="none" stroke={ops.bibColor} strokeOpacity="0.35" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
                  <g clipPath="url(#course-covered)">
                    <path d={AREA} fill={ops.bibColor} fillOpacity="0.22" />
                    <path d={LINE} fill="none" stroke={ops.bibColor} strokeWidth="3.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
                  </g>
                </svg>
                {/* start / finish */}
                <span className="absolute bottom-0 left-0 top-0 w-px bg-[var(--rd-ink)]/40" aria-hidden />
                <span className="absolute bottom-0 right-0 top-0 w-px bg-[var(--rd-ink)]/40" aria-hidden />

                {/* checkpoints */}
                {stops.map((c, i) => {
                  const x = c.km / km;
                  const y = yAt(x);
                  return (
                    <span key={c.label}>
                      <span className="absolute bottom-0 w-px border-l border-dashed border-[var(--rd-line)]" style={{ left: `${x * 100}%`, top: `${y}%` }} aria-hidden />
                      <span className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x * 100}%`, top: `${y}%` }}>
                        <span className="block h-3 w-3 rounded-full border-2 bg-white" style={{ borderColor: ops.bibColor }} />
                        <span className={`absolute bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-white px-1.5 py-0.5 text-[10.5px] font-semibold leading-4 text-[var(--rd-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.12)] ${i % 2 ? "hidden sm:block" : ""}`}>
                          {c.label} · {formatDuration(timeAt(c.km, pace)).replace(/^0:/, "")}
                        </span>
                      </span>
                    </span>
                  );
                })}

                {/* heritage landmarks on the way */}
                {marks.map((l) => {
                  const x = l.km / km;
                  const Icon = SPOT_ICON[LANDMARKS.indexOf(l0(l.label))];
                  return (
                    <span key={l.label} className="absolute -translate-x-1/2" style={{ left: `${x * 100}%`, bottom: 8 }} title={l.label}>
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--rd-ink)] text-white shadow">
                        <Icon className="h-3.5 w-3.5" aria-hidden />
                      </span>
                    </span>
                  );
                })}

                {/* runner */}
                <div ref={runnerRef} className="pointer-events-none absolute left-0 top-[60%] z-10 -translate-x-1/2 -translate-y-1/2">
                  <span className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-25" style={{ background: ops.bibColor }} />
                  <span className="relative block h-4 w-4 rounded-full border-[3px] border-white shadow" style={{ background: ops.bibColor }} />
                  <span className="absolute left-1/2 top-5 -translate-x-1/2 whitespace-nowrap rounded-md bg-[var(--rd-ink)] px-2 py-0.5 text-[11px] font-semibold text-white">
                    <span ref={readoutRef}>0.0 km · 0:00:00</span>
                  </span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between text-[12px] font-medium text-[var(--rd-text)]">
                <span>Start · Vishwa Shanti Stupa</span>
                <span>Finish · {ops.distance.replace(/\s*KM$/i, "")} km</span>
              </div>

              <ul className="mt-5 grid grid-cols-1 gap-3 border-t border-[var(--rd-line)] pt-4 sm:grid-cols-3" aria-label="Heritage on the course">
                {LANDMARKS.map((l, i) => {
                  const Icon = SPOT_ICON[i];
                  return (
                  <li key={l.label} className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--rd-ink)] text-white" aria-hidden>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-[14px] font-semibold leading-5 text-[var(--rd-ink)]">{l.label}</span>
                      <span className="block text-[13px] leading-[18px] text-[var(--rd-text)]">{i === 0 ? "Start and finish" : l.sub}</span>
                    </span>
                  </li>
                  );
                })}
              </ul>
              <p className="mt-4 text-[11.5px] text-[var(--rd-mute)]">Elevation is illustrative. The official certified course map will be published before race day.</p>
            </div>

            {/* planner */}
            <aside className="flex flex-col rounded-[16px] bg-[var(--rd-ink)] p-5 text-white sm:p-6 lg:col-span-4" aria-live="polite">
              <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-white/55">Your {label(ops.distance)}</p>
              <p className="mt-1 text-[44px] font-semibold leading-[48px] tracking-tight">{formatDuration(total)}</p>
              <p className="text-[14px] text-white/70">Finish around {arrivalClock(ops.startTime, total)} (gun {formatClock(ops.startTime)})</p>

              <div className="mt-5">
                <div className="flex items-baseline justify-between">
                  <label htmlFor="course-pace" className="text-[13px] font-medium text-white/80">Your pace</label>
                  <span className="text-[15px] font-semibold">{formatPace(pace)} /km</span>
                </div>
                <input
                  id="course-pace"
                  type="range"
                  min={210}
                  max={600}
                  step={5}
                  value={pace}
                  onChange={(e) => setPace(Number(e.target.value))}
                  className="mt-2 w-full accent-[var(--rd-accent)]"
                  aria-valuetext={`${formatPace(pace)} per kilometre`}
                />
                <div className="mt-2 flex gap-2">
                  {PRESETS.map((p) => (
                    <button key={p.name} type="button" onClick={() => setPace(p.pace)} className={`h-8 flex-1 rounded-full border text-[12.5px] font-medium transition-colors ${pace === p.pace ? "border-white bg-white text-[var(--rd-ink)]" : "border-white/25 text-white/80 hover:border-white/60"}`}>
                      {p.name} {formatPace(p.pace)}
                    </button>
                  ))}
                </div>
              </div>

              <div className={`mt-5 flex items-start gap-2.5 rounded-xl p-3 text-[13px] leading-5 ${inside ? "bg-emerald-500/15 text-emerald-100" : "bg-amber-500/20 text-amber-100"}`}>
                {inside ? <LuCircleCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /> : <LuTriangleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />}
                <span>
                  {inside ? `${formatDuration(cut - total)} inside the ${formatCutoff(ops.cutoffMinutes)} cut-off.` : `${formatDuration(total - cut)} over the ${formatCutoff(ops.cutoffMinutes)} cut-off.`} Keep {formatPace(slowest)} /km or faster to finish in time.
                </span>
              </div>

              <div className="mt-5 flex-1">
                <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-white/55">{stops.length ? "Timing checkpoints" : "Timing"}</p>
                {stops.length ? (
                  <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
                    {stops.map((c) => (
                      <li key={c.label} className="flex items-baseline justify-between border-b border-white/10 pb-1">
                        <span className="text-white/70">{c.label}</span>
                        <span className="font-semibold tabular-nums">{formatDuration(timeAt(c.km, pace))}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-[13px] text-white/70">This run is untimed. Finish at your own pace and enjoy it.</p>
                )}
              </div>

              <Link href="/how-it-works/runner" className="rd-btn mt-6 w-full !bg-white !text-[var(--rd-ink)] hover:!bg-[#ffe7ad]">
                How to register for {label(ops.distance)} <LuArrowRight aria-hidden />
              </Link>
            </aside>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
