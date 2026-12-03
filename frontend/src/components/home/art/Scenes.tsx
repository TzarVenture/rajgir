import type { CSSProperties } from "react";

/**
 * Small looping illustrations for the platform section (CSS only, classes in site-theme.css `.rda-*`).
 * Each scene fills a fixed-height box and is decorative (aria-hidden).
 */
const d = (s: number): CSSProperties => ({ animationDelay: `${s}s` });
const frame = "relative h-[148px] w-full overflow-hidden rounded-[10px] bg-[var(--rd-soft)]";

/** A registration card whose Pay button turns into "Paid" and back. */
export function PayScene() {
  return (
    <div className={frame} aria-hidden>
      <div className="absolute inset-x-5 top-4 rounded-[10px] border border-[var(--rd-line)] bg-white p-3 shadow-[var(--rd-shadow)]">
        <div className="flex items-center justify-between">
          <span className="h-2 w-24 rounded-full bg-[var(--rd-ink)]/80" />
          <span className="rounded-full bg-[var(--rd-accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--rd-accent)]">Half marathon</span>
        </div>
        <div className="mt-2 space-y-1.5">
          <div className="flex justify-between"><span className="h-1.5 w-20 rounded-full bg-black/10" /><span className="h-1.5 w-10 rounded-full bg-black/10" /></div>
          <div className="flex justify-between"><span className="h-1.5 w-14 rounded-full bg-black/10" /><span className="h-1.5 w-8 rounded-full bg-black/10" /></div>
        </div>
        <div className="rda-btn relative mt-3 flex h-8 items-center justify-center rounded-[8px] text-[12px] font-semibold text-white">
          <span className="rda-label-a absolute">Pay now</span>
          <span className="rda-label-b absolute flex items-center gap-1">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path pathLength={1} d="M5 12.5l4.5 4.5L19 7" className="rda-tick" /></svg>
            Paid
          </span>
        </div>
      </div>
    </div>
  );
}

/** Three stacked dashboard cards that drift gently. */
export function DashScene() {
  const cards = [
    { c: "#E31B23", t: "-2deg", x: "6%", y: 14, w: "Bib #1042" },
    { c: "#1D4ED8", t: "1.5deg", x: "22%", y: 58, w: "Team roster" },
    { c: "#0F766E", t: "-1.5deg", x: "38%", y: 102, w: "GST invoice" },
  ];
  return (
    <div className={frame} aria-hidden>
      {cards.map((k, i) => (
        <div key={k.w} className="rda-float absolute w-[56%] rounded-[10px] border border-[var(--rd-line)] bg-white px-2.5 py-1.5 shadow-[var(--rd-shadow)]" style={{ left: k.x, top: k.y, ["--r" as string]: k.t, animationDelay: `${i * 0.7}s` } as CSSProperties}>
          <div className="flex items-center gap-2">
            <span className="h-5 w-5 rounded-[6px]" style={{ background: k.c }} />
            <span className="text-[11px] font-semibold text-[var(--rd-ink)]">{k.w}</span>
          </div>
          
        </div>
      ))}
    </div>
  );
}

/** Weekly training bars that grow, with a pace line drawing over them. */
export function TrainScene() {
  const bars = [30, 44, 38, 56, 50, 70, 62, 84];
  return (
    <div className={frame} aria-hidden>
      <div className="absolute inset-x-5 bottom-4 top-5 flex items-end gap-2">
        {bars.map((h, i) => (
          <span key={i} className="rda-bar flex-1 rounded-t-[4px]" style={{ height: `${h}%`, background: i === bars.length - 1 ? "var(--rd-accent)" : "#e8d3d3", ...d(i * 0.12) }} />
        ))}
      </div>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="absolute inset-x-5 top-5 h-[60%] w-[calc(100%-40px)]">
        <path pathLength={1} d="M2 32 C 18 30, 24 24, 38 24 S 60 14, 72 12 S 90 6, 98 3" fill="none" stroke="var(--rd-ink)" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" className="rda-line" />
      </svg>
    </div>
  );
}

/** A dashed route winding between hills to a pin that pings. */
export function MapScene() {
  return (
    <div className={frame} aria-hidden>
      <svg viewBox="0 0 240 148" className="absolute inset-0 h-full w-full">
        <path d="M0 120 L40 82 L74 112 L118 70 L160 108 L200 76 L240 104 V148 H0Z" fill="#e7efe6" />
        <path d="M0 132 L52 100 L96 126 L150 92 L196 122 L240 98 V148 H0Z" fill="#d3e4d2" />
        <path d="M18 124 C 54 96, 82 128, 118 98 S 176 70, 206 54" fill="none" stroke="var(--rd-ink)" strokeWidth="2.4" strokeLinecap="round" className="rda-dash" />
        <circle cx="18" cy="124" r="5" fill="#fff" stroke="var(--rd-ink)" strokeWidth="2.4" />
        <g transform="translate(206 54)">
          <path d="M0 -14 C 7 -14, 11 -9, 11 -4 C 11 3, 0 14, 0 14 C 0 14, -11 3, -11 -4 C -11 -9, -7 -14, 0 -14Z" fill="var(--rd-accent)" />
          <circle cy="-4" r="4" fill="#fff" />
        </g>
      </svg>
    </div>
  );
}

/** A support conversation: two bubbles appear, then typing dots, on a loop. */
export function ChatScene() {
  return (
    <div className={`${frame} flex flex-col justify-center gap-2 px-5`} aria-hidden>
      <div className="rda-bubble self-end rounded-[12px] rounded-br-[3px] bg-[var(--rd-ink)] px-3 py-1.5 text-[11.5px] text-white">Where do I collect my bib?</div>
      <div className="rda-bubble self-start rounded-[12px] rounded-bl-[3px] border border-[var(--rd-line)] bg-white px-3 py-1.5 text-[11.5px] text-[var(--rd-ink)]" style={d(1.4)}>At the expo, Kund Ground.</div>
      <div className="rda-bubble flex w-12 items-center justify-center gap-1 self-start rounded-[12px] rounded-bl-[3px] border border-[var(--rd-line)] bg-white py-2" style={d(2.8)}>
        {[0, 1, 2].map((i) => (
          <span key={i} className="rda-dot h-1.5 w-1.5 rounded-full bg-[var(--rd-mute)]" style={d(i * 0.18)} />
        ))}
      </div>
    </div>
  );
}

/** A roster filling up: avatars pop in one by one in different colours. */
export function CrewScene() {
  const colors = ["#E31B23", "#1D4ED8", "#0F766E", "#B45309", "#7C3AED", "#15803D", "#C026D3", "#334155"];
  return (
    <div className={`${frame} flex flex-col justify-center px-5`} aria-hidden>
      <div className="grid grid-cols-8 gap-2">
        {colors.map((c, i) => (
          <span key={c} className="rda-appear flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold text-white" style={{ background: c, ...d(i * 0.35) }}>
            {"ABCDEFGH"[i]}
          </span>
        ))}
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-black/10">
        <span className="rda-bar block h-full w-full origin-left rounded-full bg-[var(--rd-accent)]" style={{ animationName: "rda-fill", animationDuration: "8s", animationIterationCount: "infinite", animationTimingFunction: "ease-in-out" }} />
      </div>
      <p className="mt-1.5 text-[11px] font-medium text-[var(--rd-mute)]">One account, the whole team</p>
    </div>
  );
}
