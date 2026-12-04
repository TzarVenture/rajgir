import Link from "next/link";
import { LuArrowRight } from "react-icons/lu";
import { HOME_ROLES, type HomeRoleId } from "@/lib/home/roles";
import type { RaceCategoryView } from "@/lib/raceCategory";

const short = (distance: string) => distance.replace(/\s*KM$/i, "K");
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";

/** Real event photos per role (the library has six, so a few roles share one with a different crop). */
const PHOTO: Record<HomeRoleId, { src: string; pos: string }> = {
  runner: { src: "/images/runnerCard.jpg", pos: "50% 40%" },
  volunteer: { src: "/images/volunteerCard.jpg", pos: "50% 30%" },
  influencer: { src: "/images/home/hero-scene.jpg", pos: "20% 60%" },
  team: { src: "/images/home/tile-runners.jpg", pos: "50% 50%" },
  corporate: { src: "/images/home/tile-valley.jpg", pos: "20% 60%" },
  school: { src: "/images/home/tile-runners.jpg", pos: "85% 70%" },
  sponsor: { src: "/images/home/hero-scene.jpg", pos: "80% 50%" },
  vendor: { src: "/images/home/tile-valley.jpg", pos: "80% 50%" },
  tourism: { src: "/images/home/tile-heritage.jpg", pos: "50% 40%" },
};

/** Nine role dots circling the event mark: the closing tile of the grid. */
function Orbit() {
  const n = HOME_ROLES.length;
  return (
    <svg viewBox="0 0 240 240" className="h-full w-full" aria-hidden>
      <circle cx="120" cy="120" r="86" fill="none" stroke="#fff" strokeOpacity="0.16" strokeDasharray="3 6" />
      <circle cx="120" cy="120" r="54" fill="none" stroke="#fff" strokeOpacity="0.1" />
      <g style={{ transformBox: "fill-box", transformOrigin: "center", animation: "rj-spin-slow 36s linear infinite" }}>
        {HOME_ROLES.map((r, i) => {
          const a = (i / n) * Math.PI * 2 - Math.PI / 2;
          return <circle key={r.id} cx={120 + Math.cos(a) * 86} cy={120 + Math.sin(a) * 86} r="11" fill={r.color} stroke="#fff" strokeWidth="3" />;
        })}
      </g>
      <circle cx="120" cy="120" r="30" fill="var(--rd-accent)" />
      <path d="M104 126 l9 -18 8 11 6 -7 9 14Z" fill="#fff" />
    </svg>
  );
}

/**
 * "Whoever you are": four columns of tall cards, one per role. Each card is an animated illustration, the role
 * name, a one-line promise and the action. The whole card is the link (no colour-change hover). The closing tile
 * sends visitors who are unsure to the how-it-works guide. Content comes from lib/home/roles.ts (built on AUDIENCES).
 */
/** `categories`: open race categories (longest first) from the database, for the runner card's range. */
export function RolesHub({ categories }: { categories: RaceCategoryView[] }) {
  const range =
    categories.length > 1
      ? `Run from ${short(categories[categories.length - 1].distance)} to ${short(categories[0].distance)}`
      : categories.length === 1
        ? `Run the ${short(categories[0].distance)}`
        : null;
  return (
    <section id="roles" className="rd-section scroll-mt-24" aria-labelledby="roles-heading">
      <div className="rd-wrap">
        <div id="roles-heading">
          <SectionHeading eyebrow="One platform, every role" title="Whoever you are, there is a place for you" subtitle="Pick your role to sign up. Each one gets its own dashboard." />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {HOME_ROLES.map((r, i) => (
            <Reveal key={r.id} index={i % 4} className={i === HOME_ROLES.length - 1 ? "col-span-2 sm:col-span-1" : undefined}>
              <Link
                href={r.guideHref}
                aria-label={`${r.name}: see how it works`}
                className="group flex h-full flex-col overflow-hidden rounded-[18px] border border-[var(--rd-line)] bg-white transition-all duration-300 hover:-translate-y-1 hover:shadow-[var(--rd-shadow)] focus-visible:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <span className="relative block h-[128px] overflow-hidden sm:h-[220px] bg-[var(--rd-ink)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={PHOTO[r.id].src}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    style={{ objectPosition: PHOTO[r.id].pos }}
                  />
                  <span className="absolute inset-0" style={{ background: `linear-gradient(180deg, rgba(8,10,16,0) 45%, rgba(8,10,16,0.55) 100%)` }} aria-hidden />
                  <span className="absolute inset-x-0 bottom-0 h-1" style={{ background: r.color }} aria-hidden />
                </span>
                <span className="flex flex-1 flex-col gap-1 p-3.5 sm:p-5">
                  <span className="text-[15px] font-semibold leading-5 text-[var(--rd-ink)] sm:text-[17px] sm:leading-6">{r.name}</span>
                  <span className="text-[12.5px] leading-[18px] text-[var(--rd-text)] sm:text-[13.5px] sm:leading-5">{r.id === "runner" && range ? range : r.blurb}</span>
                  <span className="mt-auto inline-flex items-center gap-1.5 pt-2.5 text-[13px] font-semibold sm:pt-3 sm:text-[14px]" style={{ color: r.color }}>
                    See how it works
                    <LuArrowRight className="transition-transform duration-300 group-hover:translate-x-1" aria-hidden />
                  </span>
                </span>
              </Link>
            </Reveal>
          ))}

          <Reveal index={1} className="col-span-2 lg:col-span-3">
            <div className="relative flex h-full min-h-[240px] flex-col justify-center gap-4 overflow-hidden rounded-[18px] bg-[var(--rd-ink)] p-6 text-white sm:p-10">
              <div className="pointer-events-none absolute -right-8 top-1/2 hidden h-[300px] w-[300px] -translate-y-1/2 sm:block lg:right-6 lg:h-[340px] lg:w-[340px]">
                <Orbit />
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-white/55">Not sure where you fit?</span>
              <h3 className="max-w-[420px] text-[22px] font-semibold leading-7 tracking-tight text-white sm:text-[28px] sm:leading-9">Every role has a guide, from first sign-up to race day.</h3>
              <p className="max-w-[400px] text-[14.5px] leading-6 text-white/70">Media and organisers join by invitation.</p>
              <div>
                <Link href="/how-it-works" className="rd-btn !bg-white !text-[var(--rd-ink)] hover:!bg-[#ffe7ad]">
                  See how each role works <LuArrowRight aria-hidden />
                </Link>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
