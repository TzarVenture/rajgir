import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { HOME_ROLES } from "@/lib/home/roles";

describe("homepage roles hub", () => {
  it("covers the registrable roles and not media or visitors", () => {
    const ids = HOME_ROLES.map((r) => r.id);
    assert.ok(ids.includes("runner") && ids.includes("volunteer") && ids.includes("sponsor"));
    assert.ok(!ids.includes("media" as never) && !ids.includes("visitor" as never));
  });

  it("every role has an icon, colour and a start link to an existing registration page", () => {
    for (const r of HOME_ROLES) {
      assert.ok(r.icon && /^#[0-9A-F]{6}$/i.test(r.color), r.id);
      assert.match(r.startHref, /^\/register\/[a-z]+$/, r.id);
      assert.ok(existsSync(`src/app/(site)${r.startHref}/page.tsx`), `${r.startHref} has no page`);
    }
  });

  it("every role card opens its how-it-works guide, which is a real route", () => {
    assert.ok(existsSync("src/app/(site)/how-it-works/[audience]/page.tsx"));
    for (const r of HOME_ROLES) {
      assert.equal(r.guideHref, `/how-it-works/${r.id}`, r.id);
    }
  });
});
