import Link from "next/link";
import type { CSSProperties } from "react";
import { LuArrowRight } from "react-icons/lu";
import { EVENT, formatDate } from "@/lib/event";
import { firstStartTime, type RaceCategoryView } from "@/lib/raceCategory";
import { HeroCountdown } from "./HeroCountdown";

const delay = (i: number) => ({ "--i": i }) as CSSProperties;

/** The four ways into the event. Every card keeps its photo, label, title and action. */
const TILES = [
  { key: "volunteer", color: "#E31B23", href: "/how-it-works/volunteer", image: "/images/volunteerCard.jpg", alt: "Volunteers in black crew T-shirts raising their hands in a high five", position: "50% 30%", label: "Community & Crew", title: "I'm a volunteer", action: "Join the crew" },
  { key: "sponsor", color: "#1D4ED8", href: "/how-it-works/sponsor", image: "/images/home/tile-runners.jpg", alt: "A group of runners on a winding hill road at sunrise", position: "50% 50%", label: "Brand Partners", title: "I'm a sponsor", action: "Back the marathon" },
  { key: "tourism", color: "#0F766E", href: "/how-it-works/tourism", image: "/images/home/tile-heritage.jpg", alt: "The Vishwa Shanti Stupa above the Cyclopean Wall, an ancient gateway and a hot spring in Rajgir", position: "50% 40%", label: "Hospitality & Stay", title: "I'm in tourism", action: "List your stay or tours" },
  { key: "vendor", color: "#B45309", href: "/how-it-works/vendor", image: "/images/home/tile-valley.jpg", alt: "Misty green valleys of Rajgir in golden morning light with runners on the road", position: "50% 50%", label: "Expo & Stalls", title: "I'm a vendor", action: "Book an expo stall" },
] as const;

/**
 * Hero: one wide photo tile (headline, countdown, Register, distances, an animated course line) with the four role
 * cards in a row that overlaps its lower edge. Same elements as before, flatter and tighter (design_final.md).
 */
/** `categories`: open race categories from the database (longest first). */
export function HeroBento({ categories }: { categories: RaceCategoryView[] }) {
  const firstGun = firstStartTime(categories);
  return (
    <section aria-label="Rajgir Marathon 2027">
      <div className="relative isolate min-h-[480px] overflow-hidden border-b border-[var(--rd-line)] bg-[#F5E9D3] lg:min-h-[520px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/home/hero-scene.jpg"
          alt="Runners on a winding hill road at sunrise below the Vishwa Shanti Stupa and the ancient walls of Rajgir"
          className="absolute inset-0 -z-20 h-full w-full object-cover object-[62%_50%]"
          fetchPriority="high"
        />
        {/* Soft dark gradient behind the text so white copy stays readable and the photo keeps its colour. */}
        <div className="absolute inset-0 -z-10 hidden md:block" style={{ background: "linear-gradient(90deg, rgba(17,17,17,0.74) 0%, rgba(17,17,17,0.55) 32%, rgba(17,17,17,0) 62%)" }} aria-hidden />
        <div className="absolute inset-0 -z-10 md:hidden" style={{ background: "linear-gradient(180deg, rgba(17,17,17,0.72) 0%, rgba(17,17,17,0.6) 60%, rgba(17,17,17,0.35) 100%)" }} aria-hidden />

        <div className="mx-auto w-full max-w-[1280px] px-6">
        <div className="flex max-w-[680px] flex-col items-start gap-4 pb-[216px] pt-10 sm:pb-28 sm:pt-14">
          <div className="rj-rise flex flex-wrap items-center gap-2" style={delay(0)}>
            <span className="inline-flex h-7 items-center rounded-full bg-[var(--rd-accent)] px-3 text-[13px] font-medium text-white">
              Registrations open
            </span>
            <span className="inline-flex h-7 items-center rounded-full border border-white/40 bg-white/15 px-3 text-[13px] font-medium text-white backdrop-blur-sm">
              {formatDate(EVENT.raceDate, { day: "numeric", month: "short", year: "numeric" })}
            </span>
          </div>

          <h1 className="rd-h1 rj-rise !text-white" style={delay(1)}>
            Where every step tells a <span className="text-[#FF5A5F]">story.</span>
          </h1>
          <p className="rj-rise max-w-md text-[16px] leading-[26px] text-white/85" style={delay(2)}>
            Run through the heritage, hills and history of Rajgir, Bihar.
          </p>

          <div className="rj-rise flex flex-wrap items-center gap-3" style={delay(3)}>
            <Link href="/how-it-works/runner" className="rd-btn rd-btn-primary">
              Register now <LuArrowRight aria-hidden />
            </Link>
            <Link href="/tourism" className="rd-btn !border-white/60 !bg-transparent !text-white hover:!bg-white/15">
              Explore Rajgir
            </Link>
          </div>

          <div className="rj-rise flex flex-wrap items-center gap-2" style={delay(4)} aria-label="Race distances">
            {categories.map((c) => (
              <Link key={c.id} href={`/register/runner?distance=${encodeURIComponent(c.distance)}`} className="rd-chip !border-white/40 !bg-white/15 !text-white hover:!bg-white/25">
                {c.distance.replace(/\s*KM$/i, "K")}
              </Link>
            ))}
          </div>
          <HeroCountdown className="rj-rise" light startTime={firstGun} />
          {firstGun ? <p className="sr-only">First start {firstGun}</p> : null}
        </div>
        </div>

      </div>

      {/* Role cards overlap the tile's lower edge */}
      <div className="relative z-10 mx-auto -mt-[194px] pb-3.5 sm:pb-0 w-full sm:-mt-16 max-w-[1280px] px-6">
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {TILES.map((t, i) => (
          <Link
            key={t.key}
            href={t.href}
            className="rj-rise group relative flex min-h-[84px] flex-col items-start justify-end gap-3 rounded-[12px] p-3.5 text-white sm:min-h-0 sm:flex-row sm:items-center sm:justify-start sm:p-3 transition-transform duration-200 hover:-translate-y-0.5"
            style={{ ...delay(i + 3), background: t.color }}
            aria-label={`${t.title}: ${t.action}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={t.image} alt={t.alt} className="hidden h-14 w-14 shrink-0 rounded-full border-2 sm:block border-white/70 object-cover" style={{ objectPosition: t.position }} loading="lazy" />
            <div className="min-w-0 flex-1">
              <p className="hidden truncate text-[11px] font-medium uppercase leading-4 tracking-[0.08em] text-white/75 sm:block">{t.label}</p>
              <p className="pr-7 text-[16px] font-semibold leading-5 text-white sm:mt-0.5 sm:pr-0 sm:text-[16px] sm:leading-6">{t.title}</p>
              <p className="text-[12.5px] font-medium leading-[18px] text-white/85 sm:text-[13px] sm:leading-5 sm:text-white/90">{t.action}</p>
            </div>
            <span className="absolute right-2.5 top-2.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full sm:static sm:h-8 sm:w-8 bg-white/20 transition-all group-hover:translate-x-0.5 group-hover:bg-white group-hover:text-[var(--rd-ink)]">
              <LuArrowRight aria-hidden />
            </span>
          </Link>
        ))}
      </div>
      </div>
    </section>
  );
}
