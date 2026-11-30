import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_TIMING, INITIAL_STATE, nextFrame, visibleText } from "@/lib/typewriter";
import type { TypewriterState } from "@/lib/typewriter";
import { SEARCH_PLACEHOLDERS } from "@/lib/navigation/search";

const PHRASES = ["Run", "Hi"];

function run(steps: number, from: TypewriterState = INITIAL_STATE) {
  const seen: string[] = [];
  let s = from;
  for (let i = 0; i < steps; i++) {
    s = nextFrame(s, PHRASES).state;
    seen.push(`${s.phase}:${visibleText(s, PHRASES)}`);
  }
  return seen;
}

describe("typewriter frames", () => {
  it("types a phrase one character at a time, then holds, erases and moves to the next", () => {
    assert.deepEqual(run(9), [
      "typing:R",
      "typing:Ru",
      "holding:Run",
      "deleting:Run",
      "deleting:Ru",
      "deleting:R",
      "typing:",
      "typing:H",
      "holding:Hi",
    ]);
  });

  it("wraps back to the first phrase after the last", () => {
    const s = run(20).at(-1)!;
    assert.match(s, /^(typing|holding|deleting):/);
    let state = INITIAL_STATE;
    const indexes = new Set<number>();
    for (let i = 0; i < 40; i++) {
      state = nextFrame(state, PHRASES).state;
      indexes.add(state.index);
    }
    assert.deepEqual([...indexes].sort(), [0, 1]);
  });

  it("holds the finished phrase for holdMs and uses the quick delays otherwise", () => {
    assert.equal(nextFrame({ index: 0, chars: 2, phase: "typing" }, PHRASES).delay, DEFAULT_TIMING.holdMs);
    assert.equal(nextFrame(INITIAL_STATE, PHRASES).delay, DEFAULT_TIMING.typeMs);
    assert.equal(nextFrame({ index: 0, chars: 3, phase: "deleting" }, PHRASES).delay, DEFAULT_TIMING.deleteMs);
    assert.equal(nextFrame({ index: 0, chars: 1, phase: "deleting" }, PHRASES).delay, DEFAULT_TIMING.gapMs);
  });

  it("is safe with no phrases", () => {
    assert.equal(visibleText(INITIAL_STATE, []), "");
    assert.deepEqual(nextFrame(INITIAL_STATE, []).state, INITIAL_STATE);
  });

  it("has real search suggestions to type", () => {
    assert.ok(SEARCH_PLACEHOLDERS.length >= 4);
    for (const p of SEARCH_PLACEHOLDERS) assert.ok(p.trim().length > 0);
  });
});
