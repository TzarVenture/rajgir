/** Pure rule for when the header's menu row (row 3) is shown. Used by SiteHeader's scroll handler and unit-tested. */

/** Within this many pixels of the top of the page the menu row is always shown. */
export const TOP_ZONE = 40;
/** Ignore scroll movements smaller than this, so trackpad jitter does not flicker the row. */
export const DEAD_ZONE = 4;

export interface MenuVisibilityInput {
  /** Current visibility. */
  visible: boolean;
  /** Current scroll position. */
  y: number;
  /** Scroll position at the last accepted movement. */
  lastY: number;
  /** A mega menu is open or hovered: never hide the row under the user's pointer. */
  menuOpen?: boolean;
}

/** Returns the new visibility. Down hides (past the top zone), up shows, the top of the page always shows. */
export function nextMenuVisible({ visible, y, lastY, menuOpen = false }: MenuVisibilityInput): boolean {
  // Overscroll (iOS rubber-banding) can report negative values: treat as the top.
  if (y <= TOP_ZONE) return true;
  const dy = y - lastY;
  if (Math.abs(dy) < DEAD_ZONE) return visible;
  if (dy < 0) return true;
  return menuOpen ? true : false;
}
