import Link from "next/link";
import { Reveal } from "./Reveal";
import { SiteIcon } from "./art/SiteIcons";
import { SectionHeading } from "./SectionHeading";

const STORIES = [
  { icon: "book" as const, from: "#C78A12", to: "#FFC928", title: "Running Through 2,500 Years: The Magadha Marathon Circuit", category: "Heritage & Culture", readTime: "4 Min Read", date: "November 2026", summary: "How the ancient capital of Magadha transformed from an imperial fortification into India's premier cultural running destination." },
  { icon: "shoe" as const, from: "#E31B23", to: "#F5A623", title: "Pacing the Hills of Rajgir: Master Training Guide", category: "Training & Advice", readTime: "6 Min Read", date: "October 2026", summary: "Expert coaching techniques on tackling rolling elevations, breathing in morning fog, and maintaining steady race split rhythms." },
  { icon: "highfive" as const, from: "#15803D", to: "#34D399", title: "Voices from the Trail: Meet the Rajgir Volunteer Crew", category: "Community", readTime: "3 Min Read", date: "September 2026", summary: "Over 400 local youth and college students undergo emergency logistics and sports event management training to power race day." },
];

/** Editorial stories: three light cards with a "coming soon" tag (the articles are not published yet). */
export function Stories() {
  return (
    <section className="rd-section" aria-labelledby="stories-heading">
      <div className="rd-wrap">
        <div id="stories-heading">
          <SectionHeading eyebrow="Stories from Rajgir" title="Heritage, training & community" subtitle="Stories, training guides and updates from the road to race day." />
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {STORIES.map((s, i) => (
            <Reveal key={s.title} index={i}>
              <article className="rd-card group flex h-full flex-col p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="rd-icon !h-9 !w-9" aria-hidden>
                    <SiteIcon name={s.icon} className="h-5 w-5" accent={s.from} />
                  </span>
                  <span className="rounded-full bg-[var(--rd-soft)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--rd-mute)]">Coming soon</span>
                </div>
                <p className="rd-label mt-4">{s.category}</p>
                <h3 className="rd-h3 mt-1 leading-snug">{s.title}</h3>
                <p className="mt-1.5 line-clamp-2 flex-1 text-[13px] leading-5">{s.summary}</p>
                <p className="rd-small mt-3">
                  {s.date} · {s.readTime}
                </p>
              </article>
            </Reveal>
          ))}
        </div>
        <div className="mt-6">
          <Link href="/contact" className="rd-link">
            View all stories
            <SiteIcon name="arrow" className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </section>
  );
}
