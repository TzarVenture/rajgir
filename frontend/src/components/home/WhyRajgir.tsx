import Link from "next/link";
import { LuArrowRight } from "react-icons/lu";
import { Reveal } from "./Reveal";

const ROAD = "M-20 360 C 160 340, 300 372, 470 346 S 760 318, 900 330 S 1120 350, 1240 322";
const FACTS = [
  { v: "2,500", l: "years of living history" },
  { v: "5", l: "sacred hills" },
  { v: "1", l: "Vishwa Shanti Stupa finish" },
];

/** "Why Rajgir": an animated sunrise scene (rising sun, drifting clouds, hills, a stupa and runners on the road). Pure SVG + CSS. */
export function WhyRajgir() {
  return (
    <section id="why-rajgir" className="rd-section scroll-mt-24" aria-labelledby="why-heading">
      <div className="rd-wrap">
        <Reveal>
          <div className="relative isolate min-h-[400px] overflow-hidden rounded-[20px] bg-[#1b1f4b]">
            <svg viewBox="0 0 1200 420" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 -z-10 h-full w-full" aria-hidden>
              <defs>
                <linearGradient id="wr-sky" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#1b1f4b" />
                  <stop offset="0.45" stopColor="#7a3f7a" />
                  <stop offset="0.8" stopColor="#f08a5d" />
                  <stop offset="1" stopColor="#ffd08a" />
                </linearGradient>
              </defs>
              <rect width="1200" height="420" fill="url(#wr-sky)" />
              {[[120, 40], [260, 90], [420, 30], [520, 78], [660, 36], [760, 100], [1010, 50], [1120, 96]].map(([x, y], n) => (
                <circle key={n} cx={x} cy={y} r="1.8" fill="#fff" style={{ animation: `rj-twinkle ${2.4 + (n % 3)}s ease-in-out ${n * 0.3}s infinite` }} />
              ))}
              <g className="rda-sun">
                <circle cx="880" cy="250" r="64" fill="#ffe7ad" />
              </g>
              <g style={{ animation: "rj-drift 22s ease-in-out infinite" }} fill="#fff" opacity="0.28">
                <rect x="560" y="120" width="170" height="16" rx="8" />
                <rect x="600" y="104" width="100" height="16" rx="8" />
              </g>
              <g style={{ animation: "rj-drift 30s ease-in-out -8s infinite" }} fill="#fff" opacity="0.2">
                <rect x="980" y="170" width="150" height="14" rx="7" />
                <rect x="1010" y="156" width="90" height="14" rx="7" />
              </g>
              <path d="M0 300 L120 250 L240 290 L380 230 L520 286 L700 214 L860 280 L1010 232 L1200 286 V420 H0Z" fill="#8a5a86" opacity="0.85" />
              <g transform="translate(700 214)" fill="#fff4dc">
                <rect x="-26" y="-8" width="52" height="8" rx="2" />
                <path d="M-20 -8 A20 20 0 0 1 20 -8Z" />
                <rect x="-1.5" y="-40" width="3" height="14" />
                <circle cy="-42" r="3" />
              </g>
              <path d="M0 340 L160 290 L300 330 L470 270 L640 326 L820 282 L1000 328 L1200 292 V420 H0Z" fill="#4a2f5e" />
              <path d="M0 380 L200 346 L420 372 L640 340 L860 370 L1060 344 L1200 360 V420 H0Z" fill="#1a1630" />
              <path d={ROAD} fill="none" stroke="#f3d9a8" strokeOpacity="0.55" strokeWidth="3" strokeDasharray="10 10" />
              {[0, 1.4, 2.8, 4.2].map((b, n) => (
                <circle key={n} r="5" fill={n === 0 ? "#ff5a5f" : "#fff"}>
                  <animateMotion dur="14s" begin={`${b}s`} repeatCount="indefinite" path={ROAD} />
                </circle>
              ))}
            </svg>

            <div className="relative flex max-w-[560px] flex-col items-start gap-4 px-6 py-10 text-white sm:px-10 sm:py-12">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#ffd9a0]">Why Rajgir</span>
              <h2 id="why-heading" className="text-[30px] font-semibold leading-9 tracking-tight text-white sm:text-[34px] sm:leading-10">
                Run where history is still standing
              </h2>
              <p className="max-w-md text-[15px] leading-6 text-white/80">Start at the Vishwa Shanti Stupa, climb past the Cyclopean Wall and finish where an empire once began.</p>
              <dl className="flex flex-wrap gap-x-8 gap-y-3">
                {FACTS.map((f) => (
                  <div key={f.l}>
                    <dt className="text-[28px] font-semibold leading-8 text-white">{f.v}</dt>
                    <dd className="text-[12.5px] text-white/70">{f.l}</dd>
                  </div>
                ))}
              </dl>
              <Link href="/tourism" className="rd-btn !bg-white !text-[var(--rd-ink)] hover:!bg-[#ffe7ad]">
                Explore Rajgir <LuArrowRight aria-hidden />
              </Link>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
