import Link from "next/link";
import { Marquee } from "./Marquee";
import { SiteIcon } from "./art/SiteIcons";

const PARTNERS = [
  { icon: "stupa" as const, tone: "#E31B23", name: "Bihar Tourism" },
  { icon: "medal" as const, tone: "#C78A12", name: "Athletics Fed. Stds" },
  { icon: "building" as const, tone: "#111827", name: "Nalanda Admin" },
  { icon: "route" as const, tone: "#059669", name: "Magadha Heritage" },
  { icon: "heartpulse" as const, tone: "#DC2626", name: "Apollo Health Partner" },
  { icon: "drop" as const, tone: "#2563EB", name: "Enerzal Hydration" },
];

/** Partners as a gently scrolling strip (text tiles until real logos are supplied). */
export function Partners() {
  return (
    <section className="rd-section overflow-hidden" aria-labelledby="partners-heading">
      <div className="rd-wrap mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="rd-label" style={{ color: "var(--rd-accent)" }}>Institutional alliances</span>
          <h2 id="partners-heading" className="rd-h2 mt-1">
            Partners &amp; supporters
          </h2>
        </div>
        <Link href="/how-it-works/sponsor" className="rd-link">
          How to sponsor
          <SiteIcon name="arrow" className="h-3 w-3" />
        </Link>
      </div>
      <div className="relative">
        <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-white to-transparent" aria-hidden />
        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-white to-transparent" aria-hidden />
        <Marquee speed={40}>
          {PARTNERS.map((p) => (
            <div key={p.name} className="rd-card mx-2 flex h-14 w-56 shrink-0 items-center gap-3 px-4 text-[14px] font-medium text-[var(--rd-ink)]">
              <span className="rd-icon !h-8 !w-8 !rounded-[8px]" aria-hidden>
                <SiteIcon name={p.icon} className="h-5 w-5" accent="#C78A12" />
              </span>
              {p.name}
            </div>
          ))}
        </Marquee>
      </div>
    </section>
  );
}
