import type { BadgeTone } from "@/components/ui";
import { PORTAL_SUPPORT_CONFIGS } from "@/lib/portalSupportConfig";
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

/** Every topic list a dashboard can offer: runner, volunteer, influencer and the six partner portals. */
export const ALL_TOPIC_LISTS: readonly (readonly { id: string; label: string }[])[] = [
  SUPPORT_TOPICS,
  VOLUNTEER_SUPPORT_TOPICS,
  INFLUENCER_SUPPORT_TOPICS,
  ...Object.values(PORTAL_SUPPORT_CONFIGS).map((c) => c.topics),
];

/**
 * A topic id shared by several dashboards (OTHER, KIT_PICKUP, ROSTER_UPLOAD...) is worded differently on each
 * form. "My tickets" does not know which form it came from, so a shared id gets one neutral name instead of
 * whichever label happened to be read last.
 */
const TOPIC_LABELS = new Map<string, string>();
const conflicted = new Set<string>();
for (const list of ALL_TOPIC_LISTS) {
  for (const { id, label } of list) {
    const known = TOPIC_LABELS.get(id);
    if (known === undefined) TOPIC_LABELS.set(id, label);
    else if (known !== label) conflicted.add(id);
  }
}
for (const id of conflicted) TOPIC_LABELS.set(id, id === "OTHER" ? "Other enquiry" : humanize(id));

/** The label shown on the form for a topic id (what the runner picked). */
export function topicLabel(id: string): string {
  return TOPIC_LABELS.get(id) ?? humanize(id);
}
