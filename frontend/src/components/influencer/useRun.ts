"use client";

import { useState, useTransition } from "react";

type Outcome = { success: boolean; error?: string };

/** Runs one server action at a time and keeps its error. The page's data is refreshed by the action itself. */
export function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");

  function run(action: () => Promise<Outcome>, onSuccess?: () => void) {
    setError("");
    start(async () => {
      try {
        const res = await action();
        if (!res.success) return setError(res.error ?? "Something went wrong. Please try again.");
        // Shown together with the refreshed data, never above the old values.
        start(() => onSuccess?.());
      } catch {
        setError("Could not reach the server. Check your connection and try again.");
      }
    });
  }

  return { pending, error, setError, run };
}
