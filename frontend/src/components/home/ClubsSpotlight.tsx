import Link from "next/link";
import { Reveal } from "./Reveal";
import { SiteIcon } from "./art/SiteIcons";

const CLUBS = [
  { name: "Patna Pacesetters", runners: 50 },
  { name: "Kolkata Striders", runners: 35 },
  { name: "Delhi NCR Roadrunners", runners: 40 },
  { name: "Ranchi Harriers Club", runners: 25 },
];

/** Running-club call to action: a short pitch with two buttons, and a "crews" panel with animated bars (sample data, labelled as such). */
export function ClubsSpotlight() {
  return (
    <section className="rd-section" aria-labelledby="clubs-heading">
      <div className="rd-wrap">
        <Reveal>
          <div className="rd-card grid grid-cols-1 items-center gap-8 bg-[var(--rd-soft)] p-6 sm:p-8 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-7">
              <span className="rd-label" style={{ color: "var(--rd-accent)" }}>Pan-India athletics community</span>
              <h2 id="clubs-heading" className="rd-h2 mt-1">
                Bring your running club or crew to Rajgir
              </h2>
              <p className="mt-2 max-w-xl text-[15px] leading-6">Reserved team canopies, custom club bibs, bulk registration discounts and team leaderboard trophies.</p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link href="/how-it-works/team" className="rd-btn rd-btn-primary">
                  <SiteIcon name="team" className="h-5 w-5" accent="#FFE08A" />
                  How clubs register
                </Link>
                <Link href="/contact" className="rd-btn rd-btn-secondary">
                  Request group bib pricing
                </Link>
              </div>
            </div>

            <div className="rd-card bg-white p-5 lg:col-span-5">
              <div className="flex items-center justify-between border-b border-[var(--rd-line)] pb-3">
                <span className="rd-label">Crews joining the movement</span>
                <span className="rounded-full bg-[var(--rd-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--rd-accent)]">Sample</span>
              </div>
              <ul className="mt-4 space-y-3.5">
                {CLUBS.map((c, i) => (
                  <li key={c.name}>
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="font-medium text-[var(--rd-ink)]">{c.name}</span>
                      <span className="text-[var(--rd-mute)]">{c.runners}+ runners</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--rd-line)]">
                      <div className="h-full origin-left rounded-full bg-[var(--rd-accent)]" style={{ width: `${(c.runners / 50) * 100}%`, animation: `rj-bar-grow 1.2s cubic-bezier(0.2,0.7,0.2,1) ${0.3 + i * 0.15}s both` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
