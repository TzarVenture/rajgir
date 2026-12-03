import { Marquee } from "./Marquee";
import { SiteIcon } from "./art/SiteIcons";

const FACTS = [
  { icon: "medal" as const, text: "AIMS-certified course" },
  { icon: "stopwatch" as const, text: "RFID chip timing with live SMS splits" },
  { icon: "stupa" as const, text: "2,500 years of living history" },
  { icon: "hills" as const, text: "Five sacred hills" },
  { icon: "route" as const, text: "Heritage finish at Vishwa Shanti Stupa" },
  { icon: "heartpulse" as const, text: "Medical aid every 1.5 km" },
];

/** Dark ticker under the hero: bold white facts, each with its animated icon in a round badge, edges fading out. */
export function FactsMarquee() {
  return (
    <div className="mt-0 bg-[var(--rd-ink)] py-3 sm:mt-10" aria-label="Event highlights">
      <div style={{ maskImage: "linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)", WebkitMaskImage: "linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)" }}>
        <Marquee speed={55}>
          {FACTS.map((f) => (
            <span key={f.text} className="mx-5 inline-flex items-center gap-3 whitespace-nowrap text-[14px] font-medium text-white">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/15">
                <SiteIcon name={f.icon} className="h-5 w-5" accent="#FF8A8F" />
              </span>
              {f.text}
              <span className="ml-5 h-1.5 w-1.5 rotate-45 bg-[var(--rd-accent)]" aria-hidden />
            </span>
          ))}
        </Marquee>
      </div>
    </div>
  );
}
