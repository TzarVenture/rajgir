import type { ApiTourismKind } from "./api";

/** One live listing in the header "Plan Your Trip" menu (served by /api/tourism/menu). */
export interface TripMenuItem {
  id: string;
  kind: ApiTourismKind;
  title: string;
  partnerName: string;
  verified: boolean;
  priceInr: number;
  unitLabel: string;
  featured: boolean;
}

export interface TripMenuData {
  /** False when the listings could not be loaded (the menu then shows a retry hint, not "none yet"). */
  ok: boolean;
  total: number;
  /** Live listings per kind (all of them, not just the ones in `items`). */
  kindCounts: Partial<Record<ApiTourismKind, number>>;
  items: TripMenuItem[];
}

export const TRIP_MENU_GROUPS: { key: string; title: string; kinds: ApiTourismKind[]; href: string }[] = [
  { key: "stays", title: "Stays & packages", kinds: ["STAY", "PACKAGE"], href: "/tourism#stays" },
  { key: "travel", title: "Transfers & tours", kinds: ["TRANSPORT", "TOUR", "OTHER"], href: "/tourism#transport" },
];

/** Splits listings into the menu groups, featured first (the API order is kept otherwise), at most `perGroup` each. */
export function groupTripMenu(data: Pick<TripMenuData, "items" | "kindCounts">, perGroup: number) {
  return TRIP_MENU_GROUPS.map((g) => {
    const all = data.items.filter((i) => g.kinds.includes(i.kind));
    const sorted = [...all.filter((i) => i.featured), ...all.filter((i) => !i.featured)];
    const count = g.kinds.reduce((n, k) => n + (data.kindCounts[k] ?? 0), 0);
    return { ...g, count: Math.max(count, all.length), items: sorted.slice(0, perGroup) };
  });
}
