import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ALL_TOPIC_LISTS, TICKET_STATUS, humanize, ticketStatus, topicLabel } from "@/lib/support";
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

describe("topics shared between dashboards", () => {
  it("reads the same everywhere, even though each form words it differently", () => {
    // KIT_PICKUP, ROSTER_UPLOAD and QUOTA_APPEAL are offered by several partner portals with different labels.
    for (const id of ["KIT_PICKUP", "ROSTER_UPLOAD", "QUOTA_APPEAL"]) assert.equal(topicLabel(id), humanize(id));
  });

  it("a topic only one dashboard offers keeps its own label", () => {
    assert.equal(topicLabel("POWER_SETUP"), ALL_TOPIC_LISTS.flat().find((t) => t.id === "POWER_SETUP")?.label);
    assert.notEqual(topicLabel("POWER_SETUP"), "Power Setup");
  });
});

describe("every topic any dashboard offers is accepted by the API", () => {
  // Same pattern as SUPPORT_TOPIC_PATTERN in backend/src/common/constants/support.ts and the form's own check.
  const PATTERN = /^[A-Z][A-Z0-9_]{1,39}$/;
  it("matches the id format for the runner, volunteer, influencer and all six partner portals", () => {
    const ids = ALL_TOPIC_LISTS.flat().map((t) => t.id);
    assert.ok(ids.length > 30, "expected the topics of all nine dashboards");
    for (const id of ids) assert.match(id, PATTERN, id);
  });
});
