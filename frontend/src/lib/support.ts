import type { BadgeTone } from "@/components/ui";
import { INFLUENCER_SUPPORT_TOPICS, SUPPORT_TOPICS, VOLUNTEER_SUPPORT_TOPICS } from "@/lib/supportData";

/** How a ticket's status reads to the person who raised it. */
export const TICKET_STATUS: Record<string, { label: string; tone: BadgeTone; hint: string }> = {
  OPEN: { label: "Open", tone: "warning", hint: "Received. Race operations will pick it up." },
  IN_PROGRESS: { label: "In progress", tone: "info", hint: "Someone is working on it." },
  RESOLVED: { label: "Resolved", tone: "success", hint: "Answered. See the reply below." },
};

/** Unknown statuses (a future value, bad data) still render sensibly instead of breaking the list. */
export function ticketStatus(status: string): { label: string; tone: BadgeTone; hint: string } {
  return TICKET_STATUS[status] ?? { label: humanize(status), tone: "neutral", hint: "" };
}

/** BIB_EXPO becomes "Bib Expo" when a topic has no label. */
export function humanize(id: string): string {
  return id
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

/** "OTHER" is offered by every dashboard under a different label, so it gets one neutral name here. */
const TOPIC_LABELS = new Map<string, string>(
  [...SUPPORT_TOPICS, ...VOLUNTEER_SUPPORT_TOPICS, ...INFLUENCER_SUPPORT_TOPICS].filter((t) => t.id !== "OTHER").map((t) => [t.id, t.label]),
);
TOPIC_LABELS.set("OTHER", "Other enquiry");

/** The label shown on the form for a topic id (what the runner picked). */
export function topicLabel(id: string): string {
  return TOPIC_LABELS.get(id) ?? humanize(id);
}
