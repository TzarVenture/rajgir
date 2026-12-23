import type { BadgeTone } from "@/components/ui";
import type {
  ApiSponsorDealStage,
  ApiSponsorDeliverableStatus,
  ApiSponsorPayment,
  ApiSponsorTermsStatus,
} from "@/lib/api";

/** "₹2,50,000" */
export const inr = (n: number | null | undefined) => (n == null ? "—" : `₹${n.toLocaleString("en-IN")}`);

/** "23 Dec 2026, 4:05 pm" in Indian time. */
export function when(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

/** "31 Jan 2027" for a YYYY-MM-DD day. */
export function day(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export const STAGE: Record<ApiSponsorDealStage, { label: string; tone: BadgeTone; sponsorHint: string; staffHint: string }> = {
  APPLICATION_PENDING: {
    label: "Application under review",
    tone: "warning",
    sponsorHint: "The organisers are reviewing your application. You can already message them here.",
    staffHint: "Approve the application, or mark it in discussion, before sending terms.",
  },
  NEGOTIATING: {
    label: "Negotiating",
    tone: "info",
    sponsorHint: "Discuss what you would like with the organisers. They will send formal terms for you to accept.",
    staffHint: "Agree the details in messages, then send the terms.",
  },
  TERMS_SENT: { label: "Terms sent", tone: "warning", sponsorHint: "Terms are waiting for you: accept them or ask for changes.", staffHint: "Waiting for the sponsor to accept or ask for changes." },
  CHANGES_REQUESTED: { label: "Changes requested", tone: "error", sponsorHint: "You asked for changes. The organisers will send a new version.", staffHint: "The sponsor asked for changes: send a new version." },
  REVISION_SENT: {
    label: "Revision sent",
    tone: "warning",
    sponsorHint: "A revised version is waiting for you. Until you accept it, the earlier agreement stays in force.",
    staffHint: "A revision is waiting for the sponsor; the earlier accepted version still applies.",
  },
  AGREED: { label: "Agreed", tone: "success", sponsorHint: "Your sponsorship terms are agreed.", staffHint: "Terms agreed. Release payments and track the checklist." },
  REJECTED: { label: "Application rejected", tone: "error", sponsorHint: "", staffHint: "The application was rejected." },
};

export const TERMS_STATUS: Record<ApiSponsorTermsStatus, { label: string; tone: BadgeTone }> = {
  SENT: { label: "Waiting for sponsor", tone: "warning" },
  ACCEPTED: { label: "Accepted", tone: "success" },
  CHANGES_REQUESTED: { label: "Changes requested", tone: "error" },
  WITHDRAWN: { label: "Withdrawn", tone: "neutral" },
  SUPERSEDED: { label: "Replaced", tone: "neutral" },
};

export function paymentBadge(p: Pick<ApiSponsorPayment, "status" | "overdue" | "refundDue">): { label: string; tone: BadgeTone } {
  if (p.status === "PAID") return { label: "Paid", tone: "success" };
  if (p.status === "CANCELLED") return { label: "Cancelled", tone: "neutral" };
  return p.overdue ? { label: "Overdue", tone: "error" } : { label: "To pay", tone: "warning" };
}

export const DELIVERABLE_STATUS: Record<ApiSponsorDeliverableStatus, { label: string; tone: BadgeTone }> = {
  TODO: { label: "To do", tone: "neutral" },
  IN_PROGRESS: { label: "In progress", tone: "info" },
  DONE: { label: "Done", tone: "success" },
};

export const APPLICATION_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  pending: { label: "Pending review", tone: "warning" },
  discussion: { label: "In discussion", tone: "info" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "error" },
};

export const TOPIC_LABEL: Record<string, string> = {
  GENERAL: "General",
  APPLICATION: "Application",
  TERMS: "Terms",
  PAYMENT: "Payment",
  OFFER: "Offer",
  GIVEAWAY: "Giveaway",
  DELIVERABLE: "Checklist",
};
