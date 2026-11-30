"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { useSearchHotkey } from "@/components/layout/useDismiss";

/** A search field registers a function that focuses it and returns true when it did (false if it is not visible). */
type Focuser = () => boolean;

interface SearchApi {
  /** Focuses the visible header search field (Ctrl/Cmd+K, the menu drawer's Search item). */
  open: () => void;
  /** Registers a focuser; returns the unregister function. */
  register: (focuser: Focuser) => () => void;
}

const SearchContext = createContext<SearchApi>({ open: () => undefined, register: () => () => undefined });

/**
 * Search is inline now (components/search/SearchBox shows its results under the field), so there is no modal to mount.
 * The provider only owns the Ctrl/Cmd+K shortcut and a registry so "open search" focuses whichever header field is visible.
 */
export function SearchProvider({ children }: { children: ReactNode }) {
  const focusers = useRef(new Set<Focuser>());

  const register = useCallback((focuser: Focuser) => {
    focusers.current.add(focuser);
    return () => {
      focusers.current.delete(focuser);
    };
  }, []);

  const open = useCallback(() => {
    for (const focus of focusers.current) {
      if (focus()) return;
    }
  }, []);

  useSearchHotkey(open);
  const api = useMemo(() => ({ open, register }), [open, register]);

  return <SearchContext.Provider value={api}>{children}</SearchContext.Provider>;
}

export const useSearch = (): SearchApi => useContext(SearchContext);

/** Registers `focuser` for the lifetime of the component. */
export function useRegisterSearch(focuser: Focuser) {
  const { register } = useSearch();
  const ref = useRef(focuser);
  useEffect(() => {
    ref.current = focuser;
  });
  useEffect(() => register(() => ref.current()), [register]);
}
