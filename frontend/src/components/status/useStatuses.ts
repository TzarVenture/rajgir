"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadStatusesAction, viewStatusAction } from "@/app/actions/statuses";
import type { ApiStatus, ApiStatusFeed } from "@/lib/api";
import { dropExpired, withSeen, without } from "@/lib/status/status";

const STALE_MS = 60_000;

/** The statuses on screen: anything past its 24 hours drops out by itself, and coming back to the tab reloads the list. */
export function useStatuses(initial: ApiStatusFeed) {
  const [all, setAll] = useState(initial);
  const [now, setNow] = useState(() => Date.now());
  const loadedAt = useRef(0);

  const refresh = useCallback(async () => {
    loadedAt.current = Date.now();
    const res = await loadStatusesAction().catch(() => null);
    if (!res?.success || !res.data) return false;
    setAll(res.data);
    setNow(Date.now());
    return true;
  }, []);

  useEffect(() => {
    loadedAt.current = Date.now();
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - loadedAt.current > STALE_MS) void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const feed = useMemo(() => dropExpired(all, now), [all, now]);

  const markSeen = useCallback((id: string) => {
    setAll((f) => withSeen(f, id));
    void viewStatusAction(id).catch(() => null); // not worth an error: it is recorded the next time it is opened
  }, []);
  const remove = useCallback((id: string) => setAll((f) => without(f, id)), []);
  const add = useCallback((status: ApiStatus) => setAll((f) => ({ ...f, mine: [...f.mine, status] })), []);
  const replace = useCallback((status: ApiStatus) => setAll((f) => ({ ...f, mine: f.mine.map((s) => (s.id === status.id ? status : s)) })), []);

  return { feed, now, refresh, markSeen, remove, add, replace };
}
