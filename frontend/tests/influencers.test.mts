import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { accountSummary, emptySocial, mainAccount, parseCount, socialInput } from "@/lib/influencers";
import { cleanReferralCode, decodeReferral, encodeReferral, safeDestination } from "@/lib/referralCookie";
import { payoutErrors, upiProblem } from "@/lib/payout";
import { portalNavForRole } from "@/lib/navigation/portalNav";

describe("influencer social account form", () => {
  it("reads whole numbers with separators and refuses the rest", () => {
    assert.equal(parseCount("45,000"), 45000);
    assert.equal(parseCount(" 1 20 000 "), 120000);
    assert.equal(parseCount("0"), 0);
    assert.equal(parseCount(""), null);
    for (const bad of ["45K", "-5", "1.5", "forty", "99999999999"]) assert.equal(parseCount(bad), undefined, bad);
  });

  it("asks for followers unless they come from elsewhere", () => {
    const draft = { ...emptySocial("INSTAGRAM"), profile: "@ravi" };
    assert.equal(socialInput(draft).ok, false);
    assert.deepEqual(socialInput({ ...draft, followers: "900" }), { ok: true, value: { platform: "INSTAGRAM", profile: "@ravi", followers: 900, avgReach: null } });
    assert.equal(socialInput(draft, { staff: true }).ok, true);
    const youtube = { ...emptySocial("YOUTUBE"), profile: "@ravi" };
    assert.equal(socialInput(youtube).ok, false);
    assert.equal(socialInput(youtube, { youtubeAuto: true }).ok, true);
    assert.equal(socialInput({ ...emptySocial("WEBSITE"), profile: "ravi.in" }).ok, true);
    assert.equal(socialInput({ ...draft, profile: "  ", followers: "900" }).ok, false);
  });

  it("describes the main account and never invents a number", () => {
    const a = { platform: "INSTAGRAM" as const, followers: null, isPrimary: false };
    const b = { platform: "YOUTUBE" as const, followers: 1200, isPrimary: true };
    assert.equal(mainAccount([a, b]), b);
    assert.equal(accountSummary(b), "YouTube, 1,200 subscribers");
    assert.equal(accountSummary(a), "Instagram");
    assert.equal(accountSummary(undefined), "No social account");
  });
});

describe("referral cookie", () => {
  const visitorId = "07ce00ff-a2fc-47a2-a3d2-4ee4f7958497";

  it("keeps the code and the visitor id", () => {
    assert.deepEqual(decodeReferral(encodeReferral({ code: "RAVI10", visitorId })), { code: "RAVI10", visitorId });
  });

  it("ignores anything it did not write", () => {
    for (const bad of [undefined, "", "RAVI10", `RAVI10.${visitorId}.x`, "RAVI10.not-a-uuid", `<script>.${visitorId}`]) assert.equal(decodeReferral(bad), null, String(bad));
  });

  it("accepts codes in any case and refuses odd ones", () => {
    assert.equal(cleanReferralCode(" ravi-10 "), "RAVI-10");
    for (const bad of ["abc", "-ravi", "ravi_10", "a".repeat(25), "../admin"]) assert.equal(cleanReferralCode(bad), null, bad);
  });

  it("never sends a visitor to another site", () => {
    assert.equal(safeDestination("/register/runner"), "/register/runner");
    for (const bad of [undefined, "", "//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)"]) assert.equal(safeDestination(bad), "/", String(bad));
  });
});

describe("influencer menu", () => {
  it("links referral links and not the hidden pages", () => {
    const hrefs = portalNavForRole("INFLUENCER").groups.flatMap((g) => g.items.map((i) => i.href));
    assert.ok(hrefs.includes("/dashboard/influencer/referrals"));
    assert.ok(!hrefs.some((h) => /brand-kit|deliverables/.test(h)));
  });
});

describe("payment details form", () => {
  const draft = { accountHolder: "Ravi Kumar", pan: "abcde1234f", upiId: "ravi@okbank", accountNumber: "1234 5678 9012", confirmAccount: "123456789012", ifsc: "sbin0001234", bankName: "SBI" };
  const none = { pan: false, accountNumber: false };
  const keys = (change: Partial<typeof draft>, saved = none) => Object.keys(payoutErrors({ ...draft, ...change }, ["payee", "upi", "bank"], saved));

  it("accepts good details and points at each wrong field", () => {
    assert.deepEqual(keys({}), []);
    assert.deepEqual(keys({ confirmAccount: "123456789013" }), ["confirmAccount"]);
    assert.deepEqual(keys({ pan: "ABC", ifsc: "KOTAK811", bankName: " " }), ["pan", "ifsc", "bankName"]);
    assert.deepEqual(Object.keys(payoutErrors({ ...draft, ifsc: "", upiId: "" }, ["payee"], none)), []);
  });

  it("lets hidden saved numbers stay empty", () => {
    const empty = { pan: "", accountNumber: "", confirmAccount: "" };
    assert.deepEqual(keys(empty), ["pan", "accountNumber"]);
    assert.deepEqual(keys(empty, { pan: true, accountNumber: true }), []);
  });

  it("tells an email address from a UPI ID", () => {
    assert.match(upiProblem("test@gmail.com") ?? "", /email/);
    for (const ok of ["ravi@okbank", "98765.43210@ybl", "Ravi-K@paytm"]) assert.equal(upiProblem(ok), undefined, ok);
  });
});
