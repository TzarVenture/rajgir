import { EVENT, formatDate } from "@/lib/event";
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";
import { SiteIcon } from "./art/SiteIcons";

const PERKS = [
  { icon: "heartpulse" as const, text: "Medical aid every 1.5 km" },
  { icon: "drop" as const, text: "Hydration and electrolytes" },
  { icon: "stopwatch" as const, text: "RFID chip timing, SMS splits" },
  { icon: "medal" as const, text: "Finisher medal" },
  { icon: "shield" as const, text: "Secure baggage and changing" },
  { icon: "bowl" as const, text: "Recovery breakfast" },
];

/** Race weekend at a glance: a three-stop timeline built from the event data, then the runner care highlights as chips. */
export function Amenities() {
  const [expoStart, expoEnd] = EVENT.expo.days;
  const stops = [
    { when: `${formatDate(expoStart.date, { day: "numeric", month: "short", year: undefined })} - ${formatDate(expoEnd.date, { day: "numeric", month: "short", year: undefined })}`, title: "Expo", text: `${EVENT.expo.venue}. Vendors, partners and the runner community.`, color: "#B45309" },
    { when: formatDate(EVENT.volunteerBriefing.at, { day: "numeric", month: "short", year: undefined }), title: "Volunteer briefing", text: `${EVENT.volunteerBriefing.venue}. Shifts, SOPs and badges.`, color: "#15803D" },
    { when: formatDate(EVENT.raceDate, { day: "numeric", month: "short", year: undefined }), title: "Race day", text: `Start and finish at ${EVENT.startFinish}.`, color: "#E31B23" },
  ];

  return (
    <section id="weekend" className="rd-section scroll-mt-24" aria-labelledby="weekend-heading">
      <div className="rd-wrap">
        <div id="weekend-heading">
          <SectionHeading eyebrow="Race weekend" title="Three days in Rajgir" subtitle="Schedules are provisional and will be confirmed on your dashboard." />
        </div>

        <ol className="grid gap-3 md:grid-cols-3">
          {stops.map((s, i) => (
            <Reveal key={s.title} as="li" index={i}>
              <div className="rd-card relative h-full overflow-hidden p-5">
                <span className="absolute inset-y-0 left-0 w-1" style={{ background: s.color }} aria-hidden />
                <p className="text-[13px] font-semibold" style={{ color: s.color }}>{s.when}</p>
                <h3 className="rd-h3 mt-1">{s.title}</h3>
                <p className="mt-1 text-[13.5px] leading-5">{s.text}</p>
              </div>
            </Reveal>
          ))}
        </ol>

        <Reveal className="mt-4">
          <ul className="flex flex-wrap gap-2" aria-label="Runner care">
            {PERKS.map((p) => (
              <li key={p.text} className="inline-flex h-9 items-center gap-2 rounded-full border border-[var(--rd-line)] bg-[var(--rd-soft)] px-3.5 text-[13px] font-medium text-[var(--rd-ink)]">
                <SiteIcon name={p.icon} className="h-5 w-5" accent="#C78A12" />
                {p.text}
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
