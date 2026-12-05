import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { istInputToIso, isoToIstInput, registerHref, registrationStateOf, toRaceCategoryView } from "@/lib/raceCategory";
import { raceChoiceSchema, runnerRegistrationSchema } from "@/lib/schemas/runnerRegistration";

/**
 * Registration windows and "choose my race later": the website must use the same open/closed rule as
 * the API, never offer a race that cannot be booked, and let a runner sign up without a race.
 */

const NOW = Date.parse("2027-03-01T12:00:00+05:30");
const BEFORE = "2027-02-01T00:00:00+05:30";
const AFTER = "2027-04-01T00:00:00+05:30";

const row = (extra: Partial<Parameters<typeof toRaceCategoryView>[0]> = {}) => ({
  id: "10 KM",
  distance: "10 KM",
  title: "10K run",
  fee: 500,
  minAge: 10,
  startTime: "06:00",
  cutoffMinutes: 120,
  capacity: 100,
  isTimed: true,
  isActive: true,
  spotsLeft: 100,
  ...extra,
});

describe("registration window (same rule as the API)", () => {
  it("is open without limits and inside the window; the opening instant is open, the closing instant closed", () => {
    assert.equal(registrationStateOf({}, NOW), "OPEN");
    assert.equal(registrationStateOf({ registrationOpensAt: BEFORE, registrationClosesAt: AFTER }, NOW), "OPEN");
    assert.equal(registrationStateOf({ registrationOpensAt: AFTER }, NOW), "NOT_YET_OPEN");
    assert.equal(registrationStateOf({ registrationClosesAt: BEFORE }, NOW), "CLOSED");
    assert.equal(registrationStateOf({ registrationOpensAt: new Date(NOW).toISOString() }, NOW), "OPEN");
    assert.equal(registrationStateOf({ registrationClosesAt: new Date(NOW).toISOString() }, NOW), "CLOSED");
  });

  it("labels races that cannot be booked, window first, then capacity", () => {
    const open = toRaceCategoryView(row(), { now: NOW });
    assert.equal(open.bookable, true);
    assert.equal(open.unavailableLabel, null);

    const upcoming = toRaceCategoryView(row({ registrationOpensAt: AFTER }), { now: NOW });
    assert.equal(upcoming.bookable, false);
    assert.equal(upcoming.registrationState, "NOT_YET_OPEN");
    assert.match(upcoming.unavailableLabel ?? "", /^Opens 1 Apr 2027$/);

    assert.equal(toRaceCategoryView(row({ registrationClosesAt: BEFORE, spotsLeft: 0 }), { now: NOW }).unavailableLabel, "Registration closed");
    const full = toRaceCategoryView(row({ spotsLeft: 0 }), { now: NOW });
    assert.equal(full.unavailableLabel, "Sold out");
    assert.equal(full.soldOut, true);
  });

  it("is safe to pass straight to Array.map (the index is not taken as the time)", () => {
    // TypeScript already rejects this; the runtime must still ignore the index if it happens anyway.
    // @ts-expect-error the second parameter is an options object, not the map index
    const [closed] = [row({ registrationClosesAt: "2020-01-01T00:00:00Z" })].map(toRaceCategoryView);
    assert.equal(closed.registrationState, "CLOSED");
    assert.equal(closed.bookable, false);
  });

  it("links a bookable race directly and anything else to sign-up with the race chosen later", () => {
    assert.equal(registerHref({ distance: "21.1 KM", bookable: true }), "/register/runner?distance=21.1%20KM");
    assert.equal(registerHref({ distance: "21.1 KM", bookable: false }), "/register/runner?race=later");
  });
});

describe("admin window inputs are IST", () => {
  it("reads a datetime-local value as IST and writes it back unchanged", () => {
    assert.equal(istInputToIso("2027-01-01T10:00"), "2027-01-01T10:00:00+05:30");
    assert.equal(Date.parse(istInputToIso("2027-01-01T10:00")!), Date.parse("2027-01-01T04:30:00Z"));
    assert.equal(isoToIstInput("2027-01-01T04:30:00.000Z"), "2027-01-01T10:00");
    assert.equal(isoToIstInput(istInputToIso("2027-10-31T23:59")), "2027-10-31T23:59");
  });

  it("treats an empty or malformed value as no limit", () => {
    assert.equal(istInputToIso(""), null);
    assert.equal(istInputToIso("2027-01-01"), null);
    assert.equal(isoToIstInput(null), "");
    assert.equal(isoToIstInput("not a date"), "");
  });
});

const details = {
  dateOfBirth: "1990-05-20",
  gender: "Female",
  bibName: "ASHA",
  bloodGroup: "O+",
  tshirtSize: "M",
  emergencyName: "Ravi Kumar",
  emergencyRelation: "Brother",
  emergencyPhone: "9876543210",
  city: "Patna",
  state: "Bihar",
  pincode: "800001",
  waiverAgreed: true,
};

describe("runner registration form: a race, or choose later", () => {
  it("accepts details with a race", () => {
    const parsed = runnerRegistrationSchema.safeParse({ ...details, raceLater: false, distance: "10 KM", selectedAddons: ["medal-engraving"] });
    assert.ok(parsed.success);
  });

  it("requires a race unless the runner chooses later", () => {
    const parsed = runnerRegistrationSchema.safeParse({ ...details, raceLater: false });
    assert.equal(parsed.success, false);
    assert.ok(!parsed.success && parsed.error.issues.some((i) => i.path[0] === "distance"));
  });

  it("accepts details alone when choosing later, and drops race fields", () => {
    const parsed = runnerRegistrationSchema.safeParse({ ...details, raceLater: true, distance: "10 KM", couponCode: "X" });
    assert.ok(parsed.success);
    assert.ok(parsed.success && !("distance" in parsed.data) && !("couponCode" in parsed.data));
  });

  it("still validates the runner's details when choosing later", () => {
    assert.equal(runnerRegistrationSchema.safeParse({ ...details, raceLater: true, waiverAgreed: false }).success, false);
    assert.equal(runnerRegistrationSchema.safeParse({ ...details, raceLater: true, pincode: "12" }).success, false);
  });

  it("validates the race picked later in the portal", () => {
    assert.ok(raceChoiceSchema.safeParse({ distance: "21.1 KM", estimatedFinishTime: "2:05" }).success);
    assert.equal(raceChoiceSchema.safeParse({ distance: " " }).success, false);
    assert.equal(raceChoiceSchema.safeParse({ distance: "21.1 KM", estimatedFinishTime: "2:75" }).success, false);
  });
});
