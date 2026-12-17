import Link from "next/link";
import { PortalIcon } from "@/components/icons/portal/PortalIcon";
import type { JourneyStep } from "@/components/portal/primitives";

/**
 * The runner's route to race day as one straight line with waypoints and a flag at the finish.
 * Done stretch: solid red. Still to run: dotted. Current step: a ringed marker. Finish: a flag.
 * The SVG only draws the line; the markers are HTML so they stay round at any width, and the labels are a real list.
 */

const W = 600;
const H = 2;
const Y = H / 2;

const STATE_WORD: Record<JourneyStep["state"], string> = { done: "done", current: "current step", todo: "to do" };

export function CourseLine({ steps, title = "Your route to race day" }: { steps: JourneyStep[]; title?: string }) {
  const n = steps.length;
  if (n === 0) return null;

  const xs = steps.map((_, i) => ((i + 0.5) / n) * W);
  const currentIdx = steps.findIndex((s) => s.state === "current");
  // The solid stretch runs up to the current step, or to the finish when everything is done.
  const reached = currentIdx >= 0 ? currentIdx : n - 1;

  return (
    <section className="pt-course" aria-label={title} style={{ ["--n" as string]: n }}>
      <div className="pt-course__chart">
        <svg className="pt-course__svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <path className="pt-course__ahead" d={`M${xs[0].toFixed(1)} ${Y} L${xs[n - 1].toFixed(1)} ${Y}`} />
          {reached > 0 ? <path className="pt-course__done" d={`M${xs[0].toFixed(1)} ${Y} L${xs[reached].toFixed(1)} ${Y}`} /> : null}
        </svg>
        {steps.map((s, i) => (
          <span
            key={s.key}
            className="pt-course__node"
            data-state={s.state}
            data-finish={i === n - 1 ? "true" : undefined}
            style={{ left: `${(xs[i] / W) * 100}%`, top: "50%" }}
            aria-hidden="true"
          >
            {i === n - 1 ? (
              <PortalIcon name="flag" size={16} />
            ) : s.state === "done" ? (
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5.5 12.5l4 4 9-9" />
              </svg>
            ) : null}
          </span>
        ))}
      </div>

      <ol className="pt-course__labels">
        {steps.map((s) => (
          <li key={s.key} data-state={s.state}>
            {s.href ? <Link href={s.href}>{s.label}</Link> : <span>{s.label}</span>}
            <span className="sr-only">, {STATE_WORD[s.state]}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
