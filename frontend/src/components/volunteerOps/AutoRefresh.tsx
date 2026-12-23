"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Re-reads the page from the server every few seconds while the tab is visible, so race control sees new SOS
 * alerts and check-ins without reloading. Paused while `paused` is true (a form is open) or the tab is hidden.
 */
export function AutoRefresh({ seconds = 20, paused = false }: { seconds?: number; paused?: boolean }) {
  const router = useRouter();
  const [last, setLast] = useState<string | null>(null);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      router.refresh();
      setLast(new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Kolkata" }));
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds, paused]);

  return (
    <span className="text-xs text-charcoal-500" aria-live="off">
      {paused ? "Live updates paused while a form is open" : `Updates every ${seconds} s${last ? ` · last ${last}` : ""}`}
    </span>
  );
}
