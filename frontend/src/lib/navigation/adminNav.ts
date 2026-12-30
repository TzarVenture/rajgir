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
    ["dashboard", "Dashboard", "overview", "Key figures, quick actions, charts and everything needing attention."],
    ["live-race", "Live Race", "radio", "Live race control: timing, incidents and alerts."],
    // Retired from sidebar (kept accessible so existing links/bookmarks never 404).
    ["approvals", "Approvals", "check", "Combined applications and appeals inbox.", true],
    ["todays-registrations", "Today's Registrations", "registration", "Registrations received today with category and payment status.", true],
    ["check-ins", "Check-ins", "check", "Kit collection and race-day check-ins.", true],
  ]),
  ...group("Finance")([
    ["payments", "Payments", "payment", "Payments ledger: every transaction, manual entries and refund status."],
    ["revenue", "Revenue", "banknote", "Captured revenue, refunds and trends by month, week or day; by source, method and race category."],
    ["analytics", "Analytics", "chart", "Payment statistics (mean, median, mode, spread), volume trends and the registration mix."],
  ]),
  // One inbox for every request that waits on the organisers, each labelled with the portal it came from.
  ...group("Appeals")([
    ["appeals", "Appeals", "checklist", "Every appeal waiting for a decision, from every portal, oldest first."],
    ["appeals/profiles", "Profile Approvals", "check", "School and company profiles waiting for approval.", true],
    ["appeals/runner-limit", "Runner Limit (50+)", "users", "Teams, schools and companies asking to register more than 50 runners.", true],
    ["appeals/community-limit", "Community Limit (5+)", "community", "Teams, schools and companies asking to run more than 5 communities.", true],
    ["appeals/member-limit", "Member Limit (100+)", "userplus", "Communities asking for more than 100 members.", true],
    ["appeals/late-entry", "Late Entry", "flag", "Runners asking to register after a race closed.", true],
    ["appeals/volunteer", "Volunteer Re-appeals", "heart", "Rejected volunteers asking to be reconsidered.", true],
    ["appeals/sponsor-offer", "Sponsor Offers", "handshake", "Sponsorship offers and appeals waiting for a decision.", true],
  ]),
  // One page per race job: the categories (fees, dates and each race's Google Maps location), and race-day arrivals.
  ...group("Races")([
    ["events", "Race Categories", "flag", "Edit race categories: fees, capacity, images, dates and each race's Google Maps location."],
    ["runner-arrivals", "Runner Arrivals", "check", "Who reached their race's start on race day (phone GPS or marked by staff), per race; mark or undo arrivals."],
  ]),
  ...group("Participants")([
    ["registrations", "Runners", "registration", "Registrations, edits, bibs, kit check-ins and late-entry appeals."],
    ["bibs", "Bibs & RFID", "check", "Dedicated 4–6 digit numeric bib table, RFID tags, auto-allocation, exports and bulk CSV upload."],
    ["influencers", "Influencers", "camera", "Applications, social accounts, approval, referral links and their results."],
  ]),
  // One unified Volunteers link in the sidebar; People, Stations & Staffing, and Race-day Roster are tabs inside.
  ...group("Volunteers")([
    ["volunteers", "Volunteers", "heart", "Approve volunteers, staff stations with dropdowns, and track race-day attendance."],
    ["volunteer-roster", "Race-day Roster", "checklist", "Who should be where today: arrived, on break, late or no-show; message a group.", true],
    ["volunteer-stations", "Volunteer Stations", "map", "Water points, marshal points and venue desks, with places needed and taken per race.", true],
    ["volunteer-attendance", "Volunteer Attendance", "checklist", "Attendance register for every volunteer: present, late, absent, hours, correction requests and CSV export.", true],
    ["volunteer-tasks", "Volunteer Tasks", "checklist", "Give tasks to a volunteer or a whole station; the volunteer or staff mark them done.", true],
  ]),
  ...group("Groups")([
    ["teams", "Teams", "users", "Running club accounts and 50+ runner quota appeals."],
    ["schools", "Schools", "school", "School accounts, student uploads and quota appeals."],
    ["corporates", "Corporates", "building", "Corporate accounts, employee registrations and quota appeals."],
  ]),
  // One page per tourism job: packages, bookings (the only place bookings and refunds are handled), verification,
  // reviews and partner applications.
  ...group("Tourism")([
    ["tourism", "Tourism Packages", "compass", "Review partner packages before they go live; correct, feature, hide or delete them."],
    ["bookings", "Tourism Bookings", "bookings", "Every tourism booking: edit, cancel, record refunds, export, and booking/revenue analytics."],
    ["tourism/verification", "Partner Verification", "shield", "Check partner documents before they get the verified badge."],
    ["tourism/reviews", "Guest Reviews", "star", "Moderate guest reviews of tourism partners."],
    ["tourism/partners", "Partner Applications", "userplus", "Hotels, transport and guides applying as tourism partners."],
  ]),
  // One page per sponsor job: accounts and their offers, each sponsor's deal (messages, terms, checklist), payments.
  ...group("Sponsors")([
    ["sponsors", "Sponsors & Offers", "handshake", "Sponsor applications, offers and giveaways waiting for a decision."],
    ["sponsor-deals", "Deals & Messages", "messages", "One page per sponsor: messages, versioned terms, payment requests and the deliverables checklist."],
    ["sponsor-payments", "Sponsor Payments", "wallet", "Every amount released to sponsors: paid, waiting, overdue and refunds due."],
  ]),
  ...group("Vendors")([
    ["vendors", "Vendors", "store", "Approve vendors, review stall interests, check compliance and manage stalls."],
    // Retired from sidebar (kept accessible so existing links never 404).
    ["partners", "Partners & Groups", "handshake", "All sponsor, vendor, hotel, tourism, school and corporate applications.", true],
    ["expo-stalls", "Expo Stalls", "boxes", "Release stall numbers, set prices and categories, and see who booked each stall.", true],
    ["stall-payments", "Stall Payments & Refunds", "payment", "Every stall payment; record refunds for payments that could not be used.", true],
    ["hotels", "Hotels", "hotel", "Hotel partners, rates and availability.", true],
  ]),
  ...group("Content & Communication")([
    ["cms", "CMS", "document", "Pages, blocks, banners, blog, news and media library."],
    ["results", "Results", "trophy", "Import timing sheets, correct results and publish each race to the Results page."],
    ["media", "Media Gallery", "camera", "Photo albums (event and race day, bib tagging) and videos for the Media and Results pages."],
    ["press-releases", "Press Releases", "news", "Write, schedule and publish press releases."],
    ["press-kit", "Press Kit", "download", "Logos, fact sheets and photos for journalists to download."],
    ["notifications", "Notifications", "bell", "In-app broadcasts and platform activity."],
    ["support", "Support Tickets", "help", "Support inbox and ticket assignment."],
    ["moderation-reports", "Moderation Reports", "incidents", "All reported chats, reviews, and replies in one moderation inbox."],
    ["chat-reports", "Chat Reports", "chat", "Reported chats with the saved messages; warn or suspend the account.", true],
    ["communities", "Communities", "community", "All communities, member-limit appeals, freeze and delete."],
    ["reports", "Exports & Reports", "spreadsheet", "On-demand Excel reports and exports."],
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
