"use client";

import { useEffect, useState } from "react";
import { prefersReducedMotion } from "@/lib/useInView";
import { DEFAULT_TIMING, INITIAL_STATE, nextFrame, visibleText } from "@/lib/typewriter";
import type { TypewriterState, TypewriterTiming } from "@/lib/typewriter";

/**
 * Text that types and erases a rotating list of phrases. Starts after mount (server and first client render show
 * `fallback`), stops while `paused` or while the tab is hidden, and under reduced motion just shows the first phrase.
 */
export function useTypewriter(phrases: readonly string[], options: { paused?: boolean; timing?: TypewriterTiming; fallback?: string } = {}): string {
  const { paused = false, timing = DEFAULT_TIMING, fallback = "" } = options;
  const [state, setState] = useState<TypewriterState | null>(null);
  const [still, setStill] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStill(prefersReducedMotion());
  }, []);

  useEffect(() => {
    if (still || paused || phrases.length === 0) return;
    let current: TypewriterState = state ?? INITIAL_STATE;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const tick = () => {
      if (stopped) return;
      if (typeof document !== "undefined" && document.hidden) {
        timer = setTimeout(tick, 600);
        return;
      }
      const { state: next, delay } = nextFrame(current, phrases, timing);
      current = next;
      setState(next);
      timer = setTimeout(tick, delay);
    };
    timer = setTimeout(tick, state ? timing.typeMs : 400);

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
    // `state` is intentionally read only on (re)start so a pause/resume continues from where it stopped.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still, paused, phrases, timing]);

  if (still) return phrases[0] ?? fallback;
  if (!state) return fallback;
  return visibleText(state, phrases);
}
