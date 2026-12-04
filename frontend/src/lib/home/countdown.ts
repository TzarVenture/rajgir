import { EVENT, IST_OFFSET } from "@/lib/event";

export interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  /** True once the marathon gun time has passed. */
  done: boolean;
}

/**
 * First gun of race day, in IST. `firstStartTime` is the earliest "HH:MM" start among the open race
 * categories (from the database, see firstStartTime() in lib/raceCategory.ts); 05:00 until they load.
 */
export function raceStart(firstStartTime = "05:00"): number {
  return new Date(`${EVENT.raceDate}T${firstStartTime}:00${IST_OFFSET}`).getTime();
}

/** Time remaining until `target` (ms since epoch) as of `now`. Never negative. */
export function timeLeft(target: number, now: number): TimeLeft {
  const diff = Math.max(0, target - now);
  const totalSeconds = Math.floor(diff / 1000);
  return {
    days: Math.floor(totalSeconds / 86_400),
    hours: Math.floor((totalSeconds % 86_400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    done: diff === 0,
  };
}
