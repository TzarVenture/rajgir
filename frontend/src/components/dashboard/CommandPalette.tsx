"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PortalIcon } from "@/components/icons/portal/PortalIcon";
import type { PortalNavGroup } from "@/lib/navigation/portalNav";

/** Ctrl+K page finder for the portal: type to filter the role's pages, arrows to move, Enter to open. */
export function CommandPalette({ open, onClose, groups }: { open: boolean; onClose: () => void; groups: PortalNavGroup[] }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups
      .flatMap((g) => g.items.map((i) => ({ ...i, group: g.label })))
      .filter((i) => !q || i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q));
  }, [groups, query]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(t);
  }, [open]);

  if (!open) return null;

  const close = () => {
    setQuery("");
    setIndex(0);
    onClose();
  };
  const go = (href: string) => {
    close();
    router.push(href);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search pages"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      style={{ position: "fixed", inset: 0, zIndex: 80, display: "flex", justifyContent: "center", alignItems: "flex-start", padding: "12vh 16px 0", background: "rgba(20,20,26,.45)" }}
    >
      <div className="pt-card" style={{ width: "100%", maxWidth: 520, boxShadow: "var(--pt-shadow)", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 16px", borderBottom: "1px solid var(--pt-line)" }}>
          <PortalIcon name="search" size={18} style={{ color: "var(--pt-mute)" }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndex((i) => Math.min(i + 1, Math.max(results.length - 1, 0)));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndex((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter" && results[index]) go(results[index].href);
            }}
            placeholder="Go to a page"
            aria-label="Search pages"
            style={{ height: 52, flex: 1, border: 0, outline: "none", background: "transparent", fontSize: 15, color: "var(--pt-ink)" }}
          />
          <span className="pt-kbd" style={{ marginLeft: 0 }}>Esc</span>
        </div>
        <ul role="listbox" style={{ listStyle: "none", margin: 0, padding: 6, maxHeight: 320, overflowY: "auto" }}>
          {results.length === 0 ? (
            <li style={{ padding: "16px 10px", fontSize: 14, color: "var(--pt-mute)" }}>No page matches “{query}”. Try a shorter word.</li>
          ) : (
            results.map((r, i) => (
              <li key={r.href} role="option" aria-selected={i === index}>
                <button
                  type="button"
                  onClick={() => go(r.href)}
                  onMouseEnter={() => setIndex(i)}
                  style={{
                    display: "flex",
                    width: "100%",
                    alignItems: "center",
                    gap: 12,
                    height: 40,
                    padding: "0 10px",
                    border: 0,
                    borderRadius: 8,
                    background: i === index ? "var(--pt-canvas)" : "transparent",
                    color: "var(--pt-ink)",
                    fontSize: 14,
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <PortalIcon name={r.icon} size={18} />
                  <span style={{ flex: 1 }}>{r.label}</span>
                  <span style={{ fontSize: 12, color: "var(--pt-mute)" }}>{r.group}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
