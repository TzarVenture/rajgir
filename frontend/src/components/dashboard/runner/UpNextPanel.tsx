import Link from "next/link";
import type { RunnerStage } from "@/lib/runnerStage";

/** The one thing the runner should look at first. A single primary action; a second one only when it is useful. */
export function UpNextPanel({ stage }: { stage: RunnerStage }) {
  return (
    <section className="pt-hero" aria-labelledby="up-next-title">
      <h2 id="up-next-title" className="pt-hero__title">
        {stage.title}
      </h2>
      <p className="pt-hero__text">{stage.text}</p>
      {stage.action || stage.secondary ? (
        <div className="pt-hero__actions">
          {stage.action ? (
            <Link href={stage.action.href} className="pt-btn pt-btn--primary">
              {stage.action.label}
            </Link>
          ) : null}
          {stage.secondary ? (
            <Link href={stage.secondary.href} className="pt-btn">
              {stage.secondary.label}
            </Link>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
