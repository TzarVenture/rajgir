"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { Avatar } from "@/components/profile/Avatar";
import { PortalIcon } from "@/components/icons/portal/PortalIcon";
import { useDismiss } from "@/components/layout/useDismiss";
import type { PortalNavItem } from "@/lib/navigation/portalNav";

/**
 * The person's account in the top bar: who they are, the pages that belong to the account, and sign out.
 * Top-right, like every product people already know. Items come from the role's `menu` in lib/navigation/portalNav.
 */
export function PortalAccountMenu({
  name,
  email,
  roleLabel,
  avatarUrl,
  items,
  activeHref,
}: {
  name: string;
  email?: string | null;
  roleLabel: string;
  avatarUrl?: string | null;
  items: PortalNavItem[];
  activeHref: string | null;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ref);

  // Move focus into the menu when it opens so it can be used from the keyboard.
  useEffect(() => {
    if (open) panelRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);

  const onPanelKey = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const entries = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const at = entries.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "ArrowDown" ? (at + 1) % entries.length : (at - 1 + entries.length) % entries.length;
    entries[next]?.focus();
  };

  return (
    <div ref={ref} className="pt-acct">
      <button
        type="button"
        className="pt-acct__btn"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${name}`}
      >
        <Avatar name={name} src={avatarUrl} className="pt-avatar" />
        <span className="pt-acct__text">
          <span className="pt-acct__name">{name.split(" ")[0]}</span>
          <span className="pt-acct__role">{roleLabel}</span>
        </span>
        <PortalIcon name="chevron" size={14} className="pt-acct__chev" style={{ transform: open ? "rotate(-90deg)" : "rotate(90deg)" }} />
      </button>

      {open ? (
        <div ref={panelRef} className="pt-acct__panel" role="menu" aria-label="Account" onKeyDown={onPanelKey}>
          <div className="pt-acct__who">
            <Avatar name={name} src={avatarUrl} className="pt-avatar pt-avatar--lg" />
            <div style={{ minWidth: 0 }}>
              <div className="pt-acct__fullname">{name}</div>
              <div className="pt-acct__meta">{email || roleLabel}</div>
            </div>
          </div>

          <div className="pt-acct__items">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                role="menuitem"
                className="pt-acct__item"
                aria-current={item.href === activeHref ? "page" : undefined}
                onClick={close}
              >
                <PortalIcon name={item.icon} size={18} />
                {item.label}
              </Link>
            ))}
          </div>

          <form action={logout} className="pt-acct__out">
            <button type="submit" role="menuitem" className="pt-acct__item pt-acct__item--out">
              <PortalIcon name="signout" size={18} />
              Sign out
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
