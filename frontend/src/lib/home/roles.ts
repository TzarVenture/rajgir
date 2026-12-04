import type { SiteIconName } from "@/components/home/art/SiteIcons";
import { AUDIENCES, type AudienceId } from "@/lib/navigation/audiences";

/**
 * Homepage "Whoever you are" cards. Titles, taglines and start links come from AUDIENCES (the single source of
 * truth for who uses the platform); this file only adds each role's colour and animated icon.
 */
export type HomeRoleId = Exclude<AudienceId, "media" | "visitor">;

export interface HomeRole {
  id: HomeRoleId;
  title: string;
  tagline: string;
  startHref: string;
  startLabel: string;
  guideHref: string;
  color: string;
  icon: SiteIconName;
  /** Short card title and one-line promise for the homepage grid. */
  name: string;
  blurb: string;
}

export const LOOK: Record<HomeRoleId, { color: string; icon: SiteIconName; name: string; blurb: string }> = {
  runner: { color: "#E31B23", icon: "runner", name: "Runner", blurb: "Run from 3K to 42.2K" },
  volunteer: { color: "#15803D", icon: "highfive", name: "Volunteer", blurb: "Join the race-day crew" },
  influencer: { color: "#C026D3", icon: "flag", name: "Creator", blurb: "Cover the race, run campaigns" },
  team: { color: "#1D4ED8", icon: "team", name: "Club or team", blurb: "Register your group" },
  corporate: { color: "#334155", icon: "building", name: "Company", blurb: "Register your employees" },
  school: { color: "#7C3AED", icon: "cap", name: "School", blurb: "Bring your students" },
  sponsor: { color: "#B45309", icon: "rings", name: "Sponsor", blurb: "Back the marathon" },
  vendor: { color: "#EA580C", icon: "bowl", name: "Vendor", blurb: "Book an expo stall" },
  tourism: { color: "#0F766E", icon: "plane", name: "Tourism partner", blurb: "Host visiting runners" },
};

export const HOME_ROLES: HomeRole[] = AUDIENCES.filter((a): a is typeof a & { id: HomeRoleId } => a.id !== "media" && a.id !== "visitor").map((a) => ({
  id: a.id,
  title: a.title,
  tagline: a.tagline,
  startHref: a.startHref,
  startLabel: a.startLabel,
  guideHref: `/how-it-works/${a.id}`,
  ...LOOK[a.id],
}));
