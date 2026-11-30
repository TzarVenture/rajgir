/** Pure frame logic for the header's self-typing search placeholder (hook: lib/useTypewriter.ts). */

export interface TypewriterState {
  /** Which phrase is on screen. */
  index: number;
  /** How many characters of it are visible. */
  chars: number;
  phase: "typing" | "holding" | "deleting";
}

export interface TypewriterTiming {
  typeMs: number;
  deleteMs: number;
  /** How long a finished phrase stays before it is erased. */
  holdMs: number;
  /** Short gap after erasing, before the next phrase starts. */
  gapMs: number;
}

export const DEFAULT_TIMING: TypewriterTiming = { typeMs: 70, deleteMs: 35, holdMs: 1700, gapMs: 320 };

export const INITIAL_STATE: TypewriterState = { index: 0, chars: 0, phase: "typing" };

/** The visible text for a state. */
export function visibleText(state: TypewriterState, phrases: readonly string[]): string {
  const phrase = phrases[state.index % Math.max(1, phrases.length)] ?? "";
  return phrase.slice(0, state.chars);
}

/** Next state and how long to wait before applying the one after it. Cycles through `phrases` forever. */
export function nextFrame(state: TypewriterState, phrases: readonly string[], timing: TypewriterTiming = DEFAULT_TIMING): { state: TypewriterState; delay: number } {
  if (phrases.length === 0) return { state, delay: timing.holdMs };
  const index = state.index % phrases.length;
  const len = phrases[index].length;

  if (state.phase === "typing") {
    if (state.chars < len) {
      const chars = state.chars + 1;
      return chars === len ? { state: { index, chars, phase: "holding" }, delay: timing.holdMs } : { state: { index, chars, phase: "typing" }, delay: timing.typeMs };
    }
    return { state: { index, chars: len, phase: "holding" }, delay: timing.holdMs };
  }

  if (state.phase === "holding") return { state: { index, chars: len, phase: "deleting" }, delay: timing.deleteMs };

  // deleting
  if (state.chars > 1) return { state: { index, chars: state.chars - 1, phase: "deleting" }, delay: timing.deleteMs };
  return { state: { index: (index + 1) % phrases.length, chars: 0, phase: "typing" }, delay: timing.gapMs };
}
