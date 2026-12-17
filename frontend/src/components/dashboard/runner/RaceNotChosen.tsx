import type { ApiRunnerRegistration } from "@/lib/api";
import { formatDate } from "@/lib/event";
import type { RaceCategoryView } from "@/lib/raceCategory";
import { RUNNER_CHOOSE_RACE_PAGE } from "@/lib/payments";
import {
  PageHeader,
  Panel,
  PanelLink,
  PortalLinkButton,
  StatePanel,
  StatusBadge,
} from "@/components/portal/primitives";

/**
 * Runner portal screens for a runner who registered with "choose my race later": their details are
 * saved, but there is no race entry (no registration number, bib, invoice or results) until they
 * choose a race on RUNNER_CHOOSE_RACE_PAGE.
 */

/** Shown on race-specific pages (bib, splits, invoice, training) until a race is chosen. */
export function ChooseRaceFirst({ feature }: { feature: string }) {
  return (
    <StatePanel
      icon="flag"
      title="Choose your race first"
      action={
        <PortalLinkButton href={RUNNER_CHOOSE_RACE_PAGE} variant="primary">
          Choose my race
        </PortalLinkButton>
      }
    >
      Your runner details are saved. Your {feature} appears here once you have chosen your race and completed the payment.
    </StatePanel>
  );
}

const HOW_IT_WORKS = [
  "Choose your race here whenever registration is open; add-ons and coupons are applied then.",
  "Pay securely to confirm your place; your registration number is issued straight away.",
  "Your bib, race-day details and results then appear in this portal.",
];

/** Overview for a runner whose race is not chosen yet: the next step, the open races and their saved details. */
export function AwaitingRaceOverview({
  runner,
  categories,
  categoriesLoaded,
}: {
  runner: ApiRunnerRegistration;
  categories: RaceCategoryView[];
  categoriesLoaded: boolean;
}) {
  const open = categories.filter((c) => c.bookable);
  const upcoming = categories.filter((c) => c.registrationState === "NOT_YET_OPEN");

  const nextStepText = !categoriesLoaded
    ? "We could not load the races just now. Please refresh in a moment."
    : open.length > 0
      ? `${open.length} race${open.length === 1 ? " is" : "s are"} open for registration. Places are given out when you choose, so popular races can fill up.`
      : upcoming.length > 0
        ? `Registration opens soon (first race opens ${upcoming[0].unavailableLabel?.replace(/^Opens /, "") ?? "soon"}). We will remind you.`
        : "No race is open for registration right now. We will remind you as soon as one opens.";

  return (
    <div className="pt-stack" style={{ gap: 32 }}>
      <PageHeader
        title={`Welcome, ${runner.firstName || "runner"}`}
        subtitle="You are registered as a runner. Choose your race to get your registration number, bib and race-day details."
        meta={<StatusBadge tone="info">Race not chosen yet</StatusBadge>}
        actions={
          open.length > 0 ? (
            <PortalLinkButton href={RUNNER_CHOOSE_RACE_PAGE} variant="primary">
              Choose my race
            </PortalLinkButton>
          ) : undefined
        }
      />

      <Panel title="Next step: choose your race">
        <p style={{ margin: 0, maxWidth: "62ch" }}>{nextStepText}</p>

        {categories.length > 0 ? (
          <ul className="pt-ruled" style={{ marginTop: 16 }}>
            {categories.map((c) => (
              <li key={c.id}>
                <span style={{ display: "grid", gap: 2 }}>
                  <span style={{ fontSize: 18, fontWeight: 600, color: "var(--pt-ink)", fontVariantNumeric: "tabular-nums" }}>{c.distance}</span>
                  <span style={{ fontSize: 13 }}>{c.title}</span>
                </span>
                <span style={{ display: "grid", gap: 6, justifyItems: "end" }}>
                  <span style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>₹{c.fee.toLocaleString("en-IN")}</span>
                  <StatusBadge tone={c.bookable ? "ok" : "neutral"}>
                    {c.unavailableLabel ?? (c.spotsLeft <= 25 ? `Open - only ${c.spotsLeft} places left` : "Open for registration")}
                  </StatusBadge>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </Panel>

      <div className="pt-grid pt-grid--main">
        <Panel title="Your saved runner details" action={<PanelLink href="/dashboard/runner/profile">Update my details</PanelLink>}>
          <ul className="pt-ruled">
            <li>
              <span>Name</span>
              <span>{runner.fullName || `${runner.firstName} ${runner.lastName}`.trim()}</span>
            </li>
            <li>
              <span>Date of birth</span>
              <span>{runner.dateOfBirth ? formatDate(runner.dateOfBirth.slice(0, 10)) : "-"}</span>
            </li>
            <li>
              <span>Name on bib</span>
              <span style={{ fontFamily: "ui-monospace, monospace" }}>{runner.bibName}</span>
            </li>
            <li>
              <span>T-shirt size</span>
              <span>{runner.tshirtSize}</span>
            </li>
            <li>
              <span>City</span>
              <span>{[runner.city, runner.state].filter(Boolean).join(", ")}</span>
            </li>
          </ul>
        </Panel>

        <Panel title="Emergency and medical" action={<PanelLink href="/dashboard/runner/medical">Update medical details</PanelLink>}>
          <ul className="pt-ruled">
            <li>
              <span>Emergency contact</span>
              <span>
                {runner.emergencyName} ({runner.emergencyRelation})
              </span>
            </li>
            <li>
              <span>Emergency mobile</span>
              <span>{runner.emergencyPhone ? `+91 ${runner.emergencyPhone}` : "-"}</span>
            </li>
            <li>
              <span>Blood group</span>
              <span>{runner.bloodGroup}</span>
            </li>
          </ul>
        </Panel>
      </div>

      <section aria-labelledby="how-heading">
        <h2 id="how-heading" className="pt-card__title" style={{ marginBottom: 8 }}>
          How it works
        </h2>
        <ol style={{ margin: 0, paddingLeft: 22, display: "grid", gap: 6, maxWidth: "62ch" }}>
          {HOW_IT_WORKS.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </section>
    </div>
  );
}
