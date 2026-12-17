/**
 * Decides the one thing the runner overview puts first ("Up next"). Pure and framework free so it can be unit tested.
 * First match wins: payment, medical, kit pickup, then the post-race states, then "all set".
 */

export type RunnerStageKey = "pay" | "medical" | "kit" | "result" | "awaiting-result" | "ready";

export interface StageLink {
  label: string;
  href: string;
}

export interface RunnerStage {
  key: RunnerStageKey;
  title: string;
  text: string;
  action?: StageLink;
  /** Second, quieter action (for example the certificate once a result is published). */
  secondary?: StageLink;
}

export interface RunnerStageInput {
  paid: boolean;
  payHref: string;
  medicalConfirmed: boolean;
  /** Live race systems are down: editing medical details is not possible, so no action is offered. */
  limited: boolean;
  kitCollected: boolean;
  /** Expo opens within 14 days (or is open). */
  expoOpenSoon: boolean;
  raceOver: boolean;
  hasResult: boolean;
  certificateReady: boolean;
  /** "Kund Ground, Rajgir, Fri and Sat" */
  expoText: string;
  /** "5:30 AM" */
  gunLabel: string;
  /** "Sun, 21 Nov" */
  dateLabel: string;
}

export function runnerStage(i: RunnerStageInput): RunnerStage {
  if (!i.paid) {
    return {
      key: "pay",
      title: "Complete your payment",
      text: "Your place is confirmed once the payment goes through.",
      action: { label: "Pay now", href: i.payHref },
    };
  }
  if (!i.medicalConfirmed && !i.raceOver) {
    return {
      key: "medical",
      title: "Confirm your medical details",
      text: "The medical team relies on your blood group and emergency contact. Check them and save once.",
      action: i.limited ? undefined : { label: "Review details", href: "/dashboard/runner/medical" },
    };
  }
  if (!i.kitCollected && i.expoOpenSoon && !i.raceOver) {
    return {
      key: "kit",
      title: "Collect your race kit",
      text: `${i.expoText}. There is no pickup on race morning.`,
      action: { label: "See pickup details", href: "/dashboard/runner/bib" },
    };
  }
  if (i.hasResult) {
    return {
      key: "result",
      title: "Your result is in",
      text: "Your official time and splits are published.",
      action: { label: "View splits", href: "/dashboard/runner/splits" },
      secondary: i.certificateReady ? { label: "View certificate", href: "/dashboard/runner/invoice" } : undefined,
    };
  }
  if (i.raceOver) {
    return {
      key: "awaiting-result",
      title: "Results are being published",
      text: "Your time and splits appear here as soon as the timing team publishes them.",
      action: { label: "See splits", href: "/dashboard/runner/splits" },
    };
  }
  return {
    key: "ready",
    title: "You are all set",
    text: `Gun time ${i.gunLabel}, ${i.dateLabel}.`,
    action: { label: "See training plan", href: "/dashboard/runner/training" },
  };
}
