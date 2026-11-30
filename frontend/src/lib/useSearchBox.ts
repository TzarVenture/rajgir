"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useHeaderUser } from "@/components/layout/HeaderAuth";
import { POPULAR_SEARCHES, buildSearchIndex, orderResults, searchEntries, stepIndex } from "@/lib/navigation/search";
import type { SearchEntry } from "@/lib/navigation/search";

/** State and behaviour of one inline search field (query, results, highlighted row, keyboard). The view is components/search/SearchBox. */
export function useSearchBox(wrapRef: RefObject<HTMLDivElement | null>, inputRef: RefObject<HTMLInputElement | null>) {
  const user = useHeaderUser();
  const router = useRouter();
  const pathname = usePathname();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const index = useMemo(() => buildSearchIndex(user?.role), [user?.role]);
  const ordered: SearchEntry[] = useMemo(() => orderResults(searchEntries(index, query)), [index, query]);
  const showPopular = query.trim() === "";
  const count = showPopular ? POPULAR_SEARCHES.length : ordered.length;

  const close = useCallback(() => setOpen(false), []);

  // A navigation closes the dropdown and clears the field.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(false);
    setQuery("");
    setActive(0);
  }, [pathname]);

  // Outside click closes it. Escape is handled in onKeyDown (so a second Escape can blur).
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, wrapRef]);

  const go = useCallback(
    (href: string) => {
      setOpen(false);
      setQuery("");
      inputRef.current?.blur();
      router.push(href);
    },
    [router, inputRef]
  );

  const onChange = (value: string) => {
    setQuery(value);
    setActive(0);
    setOpen(true);
  };

  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      if (open) setOpen(false);
      else inputRef.current?.blur();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) setOpen(true);
      else setActive((a) => stepIndex(a, 1, count));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((a) => stepIndex(a, -1, count));
    } else if (event.key === "Enter") {
      const target = showPopular ? POPULAR_SEARCHES[active] : ordered[active];
      if (target) {
        event.preventDefault();
        go(target.href);
      }
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  const clear = () => {
    setQuery("");
    setActive(0);
    inputRef.current?.focus();
  };

  return { listId, query, open, setOpen, close, active, setActive, ordered, showPopular, count, onChange, onKeyDown, clear, go };
}
