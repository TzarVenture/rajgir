import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { runnerStage, type RunnerStageInput } from "@/lib/runnerStage";

const base: RunnerStageInput = {
  paid: true,
  payHref: "/register/runner/pay?reg=R1",
  medicalConfirmed: true,
  limited: false,
  kitCollected: false,
  expoOpenSoon: false,
  raceOver: false,
  hasResult: false,
  certificateReady: false,
  expoText: "Kund Ground, Rajgir, Fri and Sat",
  gunLabel: "5:30 AM",
  dateLabel: "Sun, 21 Nov",
};
const stage = (over: Partial<RunnerStageInput>) => runnerStage({ ...base, ...over });

describe("runner overview stage", () => {
  it("asks for payment first, even when medical is also missing", () => {
    const s = stage({ paid: false, medicalConfirmed: false });
    assert.equal(s.key, "pay");
    assert.equal(s.action?.href, base.payHref);
  });

  it("asks for medical details next", () => {
    const s = stage({ medicalConfirmed: false });
    assert.equal(s.key, "medical");
    assert.equal(s.action?.href, "/dashboard/runner/medical");
  });

  it("offers no medical action when the live systems are limited", () => {
    assert.equal(stage({ medicalConfirmed: false, limited: true }).action, undefined);
  });

  it("points to kit pickup once the expo window is near and the kit is not collected", () => {
    const s = stage({ expoOpenSoon: true });
    assert.equal(s.key, "kit");
    assert.match(s.text, /Kund Ground/);
    assert.equal(s.action?.href, "/dashboard/runner/bib");
  });

  it("does not ask for the kit once it is collected", () => {
    assert.equal(stage({ expoOpenSoon: true, kitCollected: true }).key, "ready");
  });

  it("is all set with the gun time before the expo window", () => {
    const s = stage({});
    assert.equal(s.key, "ready");
    assert.match(s.text, /5:30 AM/);
  });

  it("stops asking for medical and kit after the race", () => {
    assert.equal(stage({ raceOver: true, medicalConfirmed: false, expoOpenSoon: true }).key, "awaiting-result");
  });

  it("shows the result, and the certificate only when it is ready", () => {
    const withCert = stage({ raceOver: true, hasResult: true, certificateReady: true });
    assert.equal(withCert.key, "result");
    assert.equal(withCert.secondary?.href, "/dashboard/runner/invoice");
    assert.equal(stage({ raceOver: true, hasResult: true }).secondary, undefined);
  });
});
