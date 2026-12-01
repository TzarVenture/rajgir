import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TICKET_STATUS, humanize, ticketStatus, topicLabel } from "@/lib/support";
import { INFLUENCER_SUPPORT_TOPICS, SUPPORT_TOPICS, VOLUNTEER_SUPPORT_TOPICS } from "@/lib/supportData";

describe("ticket status wording", () => {
  it("covers the three statuses the admin screen uses", () => {
    assert.deepEqual(Object.keys(TICKET_STATUS).sort(), ["IN_PROGRESS", "OPEN", "RESOLVED"]);
    assert.equal(ticketStatus("OPEN").label, "Open");
    assert.equal(ticketStatus("IN_PROGRESS").label, "In progress");
    assert.equal(ticketStatus("RESOLVED").tone, "success");
  });

  it("shows an unknown status in a readable way instead of failing", () => {
    const s = ticketStatus("WAITING_ON_USER");
    assert.equal(s.label, "Waiting On User");
    assert.equal(s.tone, "neutral");
  });
});

describe("topic labels", () => {
  it("uses the label from the form for every topic a dashboard can send", () => {
    for (const t of [...SUPPORT_TOPICS, ...VOLUNTEER_SUPPORT_TOPICS, ...INFLUENCER_SUPPORT_TOPICS]) {
      if (t.id !== "OTHER") assert.equal(topicLabel(t.id), t.label);
    }
  });

  it("OTHER reads the same for runners, volunteers and influencers (their forms word it differently)", () => {
    assert.equal(topicLabel("OTHER"), "Other enquiry");
  });

  it("falls back to a readable name for a topic it does not know", () => {
    assert.equal(topicLabel("SOMETHING_NEW"), "Something New");
    assert.equal(humanize("OTHER"), "Other");
  });
});

describe("topics match the backend list", () => {
  it("every topic id the forms offer is accepted by the API", async () => {
    // The API validates against this list (backend/src/common/constants/support.ts); keep them in sync.
    const apiTopics = new Set([
      "BIB_EXPO", "CATEGORY_CHANGE", "MEDICAL_UPDATE", "BILLING_GST", "RACE_DAY_LOGISTICS", "SHIFT_ALLOCATION", "KIT_UNIFORM", "MEALS_TRANSPORT",
      "CERTIFICATE_ATTENDANCE", "INCIDENT_ESCALATION", "PRESS_PASS", "DRONE_EQUIPMENT", "DELIVERABLES_CONTENT", "PROMO_AFFILIATE", "ATHLETE_INTERVIEWS", "OTHER",
    ]);
    for (const t of [...SUPPORT_TOPICS, ...VOLUNTEER_SUPPORT_TOPICS, ...INFLUENCER_SUPPORT_TOPICS]) assert.ok(apiTopics.has(t.id), `${t.id} must be accepted by the API`);
  });
});
