import Link from "next/link";
import { LuArrowRight, LuBrain, LuLifeBuoy, LuMapPin, LuTimer, LuWallet, LuWatch } from "react-icons/lu";
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";
import { ChatScene, CrewScene, DashScene, MapScene, PayScene, TrainScene } from "./art/Scenes";

/** What works today. Every card links to a page that exists and carries a small looping scene. */
const LIVE = [
  { Scene: PayScene, title: "Register and pay online", text: "Pick a distance, pay securely, get a GST invoice.", href: "/how-it-works/runner", cta: "See how", span: "lg:col-span-2" },
  { Scene: DashScene, title: "A dashboard for every role", text: "Bib pass, rosters, shifts, stalls and billing.", href: "/how-it-works", cta: "See roles", span: "" },
  { Scene: TrainScene, title: "Training plans", text: "Structured weeks and pace tools for every distance.", href: "/training", cta: "Start training", span: "" },
  { Scene: MapScene, title: "Rajgir travel guide", text: "Stays, sights and how to get here.", href: "/tourism", cta: "Plan your trip", span: "" },
  { Scene: ChatScene, title: "Help, one message away", text: "Raise a ticket from your dashboard and track the reply.", href: "/contact", cta: "Contact us", span: "" },
  { Scene: CrewScene, title: "Groups made easy", text: "Clubs, companies and schools register everyone under one account.", href: "/how-it-works/team", cta: "How groups register", span: "lg:col-span-2" },
];

/** Planned from the product requirements, not built yet. Shown as a quiet strip so nothing is promised as live. */
const SOON = [
  { Icon: LuTimer, label: "Live timing and results" },
  { Icon: LuBrain, label: "AI training coach" },
  { Icon: LuWallet, label: "Wallet and rewards" },
  { Icon: LuMapPin, label: "Hotel and travel booking" },
  { Icon: LuWatch, label: "Wearable sync" },
  { Icon: LuLifeBuoy, label: "Family live tracking" },
];

export function PlatformFeatures() {
  return (
    <section id="platform" className="rd-section scroll-mt-24" aria-labelledby="platform-heading">
      <div className="rd-wrap">
        <div id="platform-heading">
          <SectionHeading eyebrow="The platform" title="Everything for race weekend, in one place" subtitle="What you can do on the Rajgir Marathon platform today." />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {LIVE.map((f, i) => (
            <Reveal key={f.title} index={i % 4} className={f.span}>
              <Link href={f.href} className="rd-card group flex h-full flex-col gap-4 p-3">
                <f.Scene />
                <div className="flex flex-1 flex-col px-2 pb-2">
                  <h3 className="rd-h3">{f.title}</h3>
                  <p className="mt-1 flex-1 text-[13.5px] leading-5">{f.text}</p>
                  <span className="rd-link mt-3">
                    {f.cta} <LuArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </div>
              </Link>
            </Reveal>
          ))}
        </div>

        <Reveal className="mt-4">
          <div className="flex flex-col gap-3 rounded-[12px] border border-dashed border-[var(--rd-line)] bg-[var(--rd-soft)] px-5 py-4 sm:flex-row sm:items-center">
            <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-[var(--rd-ink)] px-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-white">Coming soon</span>
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {SOON.map((s) => (
                <li key={s.label} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--rd-text)]">
                  <s.Icon className="h-4 w-4 text-[var(--rd-mute)]" aria-hidden />
                  {s.label}
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
