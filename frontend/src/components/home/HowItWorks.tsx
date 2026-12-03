import Link from "next/link";
import { LuArrowRight, LuLayoutDashboard, LuTicket, LuUserPlus, LuUsers } from "react-icons/lu";
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";

const STEPS = [
  { Icon: LuUserPlus, title: "Create your account", text: "Sign up with your email and verify it." },
  { Icon: LuUsers, title: "Tell us who you are", text: "Runner, club, company, school or partner." },
  { Icon: LuTicket, title: "Complete your registration", text: "Pick your category or package. You only pay if your role has a fee." },
  { Icon: LuLayoutDashboard, title: "Use your dashboard", text: "Bib, schedule, roster, invoices and support in one place." },
];

/** Four steps from sign-up to dashboard, joined by a line that draws in when scrolled into view. */
export function HowItWorks() {
  return (
    <section id="how" className="rd-section scroll-mt-24" aria-labelledby="how-heading">
      <div className="rd-wrap">
        <div id="how-heading">
          <SectionHeading eyebrow="How it works" title="From sign-up to start line in four steps" />
        </div>
        <ol className="relative grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <span className="absolute left-6 top-6 hidden h-[3px] w-[calc(75%+12px)] -translate-y-1/2 rounded-full bg-[var(--rd-line)] lg:block" aria-hidden>
            <span className="rda-lineloop absolute inset-0 rounded-full bg-[var(--rd-accent)]" />
            <span className="rda-travel absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[var(--rd-accent)] shadow" />
          </span>
          {STEPS.map((s, i) => (
            <Reveal key={s.title} as="li" index={i} className="relative">
              <div className="flex items-center gap-3 lg:flex-col lg:items-start">
                <span className="relative z-10 flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[var(--rd-line)] bg-white text-[20px] text-[var(--rd-accent)] shadow-[var(--rd-shadow)]">
                  <s.Icon aria-hidden />
                  <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--rd-ink)] text-[11px] font-semibold text-white">{i + 1}</span>
                </span>
                <div>
                  <h3 className="rd-h3">{s.title}</h3>
                  <p className="text-[13.5px] leading-5">{s.text}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/signup" className="rd-btn rd-btn-primary">
            Create account <LuArrowRight aria-hidden />
          </Link>
          <Link href="/how-it-works" className="rd-btn rd-btn-secondary">
            Step-by-step guides
          </Link>
        </div>
      </div>
    </section>
  );
}
