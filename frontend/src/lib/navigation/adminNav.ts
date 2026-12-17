import type { NavIconKey } from "./icons";
import type { DashNavItem, NavPhase, NavStatus } from "./types";

type Row = [slug: string, label: string, icon: NavIconKey, description: string, hidden?: boolean, status?: NavStatus, phase?: NavPhase];

const group =
  (name: string) =>
  (rows: Row[]): DashNavItem[] =>
    rows.map(([slug, label, icon, description, hidden = false, status = "live", phase = "MVP"]) => ({
      href: `/admin/${slug}`,
      label,
      icon,
      description,
      status,
      phase,
      group: name,
      hidden,
    }));

export const ADMIN_NAV: DashNavItem[] = [
  ...group("Overview")([
    ["dashboard", "Dashboard", "overview", "Key figures and everything that needs attention today."],
    ["approvals", "Approvals", "check", "Group and partner applications and 50+ runner quota appeals waiting for a decision."],
    ["todays-registrations", "Today's Registrations", "registration", "Registrations received today with category and payment status.", true],
    ["revenue", "Revenue", "banknote", "Revenue by category, add-on and channel."],
    ["check-ins", "Check-ins", "check", "Kit collection and race-day check-ins.", true],
    ["live-race", "Live Race", "radio", "Live race control: timing, incidents and alerts."],
    ["analytics", "Analytics", "chart", "Registration breakdown, sizing and conversion summary."],
  ]),
  ...group("Appeals")([
    ["appeals", "All Appeals", "checklist", "Every appeal waiting for a decision, by type, with counts."],
    ["appeals/profiles", "Profile Approvals", "check", "School and company profiles waiting for approval."],
    ["appeals/runner-limit", "Runner Limit (50+)", "users", "Teams, schools and companies asking to register more than 50 runners."],
    ["appeals/community-limit", "Community Limit (5+)", "community", "Teams, schools and companies asking to run more than 5 communities."],
    ["appeals/member-limit", "Member Limit (100+)", "userplus", "Communities asking for more than 100 members."],
    ["appeals/late-entry", "Late Entry", "flag", "Runners asking to register after a race closed."],
  ]),
  ...group("Event Operations")([
    ["events", "Events", "flag", "Edit races, categories, fees, capacity and dates."],
    ["registrations", "Registrations", "registration", "Search, verify, edit and export registrations; filter today's sign-ups, allot bibs and track kit check-ins."],
    ["volunteers", "Volunteers", "heart", "Approve volunteers, assign stations and track attendance."],
  ]),
  ...group("Partners & Commerce")([
    ["payments", "Payments", "payment", "Transactions, refunds, reconciliation and GST invoices."],
    ["partners", "Partners & Groups", "handshake", "All sponsor, vendor, hotel, tourism, school and corporate applications."],
    ["sponsors", "Sponsors", "handshake", "Sponsor proposals, packages and deliverables.", true],
    ["vendors", "Vendors", "store", "Approve vendors, check FSSAI compliance and allocate stalls."],
    ["expo-stalls", "Expo Stalls", "boxes", "Release stall numbers, set prices and categories, and see who booked each stall."],
    ["stall-payments", "Stall Payments & Refunds", "payment", "Every stall payment; record refunds for payments that could not be used."],
    ["hotels", "Hotels", "hotel", "Hotel partners, rates and availability.", true],
    ["tourism", "Tourism", "compass", "Review partner packages before they go live; oversee guest bookings and refunds."],
    ["schools", "Schools", "school", "School accounts and student uploads.", true],
    ["corporates", "Corporates", "building", "Corporate accounts and employee registrations.", true],
    ["influencers", "Influencers", "camera", "Creator applications, campaigns and payouts."],
  ]),
  ...group("Content & Communication")([
    ["cms", "CMS", "document", "Pages, blocks, banners, blog, news and media library."],
    ["results", "Results", "trophy", "Import timing sheets, correct results and publish each race to the Results page."],
    ["media", "Media Gallery", "camera", "Photo albums (event and race day, bib tagging) and videos for the Media and Results pages."],
    ["press-releases", "Press Releases", "news", "Write, schedule and publish press releases."],
    ["press-kit", "Press Kit", "download", "Logos, fact sheets and photos for journalists to download."],
    ["notifications", "Notifications", "bell", "In-app broadcasts and platform activity."],
    ["support", "Support Tickets", "help", "Support inbox and ticket assignment."],
    ["chat-reports", "Chat Reports", "chat", "Reported chats with the saved messages; warn or suspend the account."],
    ["communities", "Communities", "community", "All communities, member-limit appeals, freeze and delete."],
    ["reports", "Reports", "spreadsheet", "On-demand Excel reports and exports."],
  ]),
  ...group("Platform")([
    ["users", "Users", "users", "All accounts across roles; suspend, approve and review."],
    ["roles", "Roles", "shield", "Role breakdown across the marathon platform."],
    ["permissions", "Permissions", "key", "Permission matrix per admin profile."],
    ["audit-logs", "Audit Logs", "scroll", "Who changed what and when."],
    ["settings", "Settings", "settings", "Event settings, quotas and feature flags."],
  ]),
];

export function findAdminNavItem(href: string): DashNavItem | undefined {
  return ADMIN_NAV.find((i) => i.href === href);
}
