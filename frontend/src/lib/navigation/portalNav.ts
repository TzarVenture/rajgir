import { registerPathForRole } from "@/lib/auth/roles";

export interface PortalNavItem {
  href: string;
  label: string;
  /** Key of the custom portal icon set (components/icons/portal/PortalIcon). */
  icon: string;
}

export interface PortalNavGroup {
  label: string;
  items: PortalNavItem[];
}

export interface PortalNav {
  /** Short label shown under the user name, for example "Runner". */
  roleLabel: string;
  /** Sidebar: what the person does in the portal. */
  groups: PortalNavGroup[];
  /** Account menu in the top bar: notifications, profile, support, marathon home. */
  menu: PortalNavItem[];
  helpdeskHref: string;
}

const NOTIFICATIONS: PortalNavItem = { href: "/dashboard/notifications", label: "Notifications", icon: "bell" };
const MY_BOOKINGS: PortalNavItem = { href: "/dashboard/bookings", label: "My bookings", icon: "bookings" };
const MY_PAYMENTS: PortalNavItem = { href: "/dashboard/payments", label: "Payments", icon: "payment" };
const REGISTER_RACE: PortalNavItem = { href: "/register/runner", label: "Race registration", icon: "flag" };
const COMMUNITIES: PortalNavItem = { href: "/dashboard/communities", label: "Communities", icon: "community" };
const NEW_COMMUNITY: PortalNavItem = { href: "/dashboard/communities/new", label: "Create community", icon: "userplus" };
const HOME: PortalNavItem = { href: "/", label: "Marathon home", icon: "home" };

function accountMenu(base: string, profileLabel: string, helpLabel: string, ...before: PortalNavItem[]): PortalNavItem[] {
  return [
    NOTIFICATIONS,
    ...before,
    { href: `${base}/profile`, label: profileLabel, icon: "profile" },
    { href: `${base}/support`, label: helpLabel, icon: "help" },
    HOME,
  ];
}

/** Role navigation for the member portal, grouped. Pure data: the layout picks one by role. */
export function portalNavForRole(role: string): PortalNav {
  switch (role) {
    case "RUNNER":
      return {
        roleLabel: "Runner",
        helpdeskHref: "/dashboard/runner/support",
        groups: [
          {
            label: "Race",
            items: [
              { href: "/dashboard/runner", label: "Overview", icon: "overview" },
              { href: "/dashboard/runner/bib", label: "Bib pass", icon: "bib" },
              { href: "/dashboard/runner/splits", label: "Results and splits", icon: "splits" },
              { href: "/dashboard/runner/race", label: "Races", icon: "flag" },
              { href: "/dashboard/runner/check-in", label: "Race-day check-in", icon: "pin" },
            ],
          },
          {
            label: "Prepare",
            items: [
              { href: "/dashboard/runner/training", label: "Training plan", icon: "training" },
              { href: "/dashboard/runner/medical", label: "Medical profile", icon: "medical" },
              { href: "/dashboard/runner/invoice", label: "Invoice and certificate", icon: "invoice" },
              MY_BOOKINGS,
              MY_PAYMENTS,
              { href: "/dashboard/runner/connect", label: "Connect with runners", icon: "userplus" },
              COMMUNITIES,
            ],
          },
        ],
        menu: accountMenu("/dashboard/runner", "Profile and account", "Support"),
      };
    case "VOLUNTEER":
      return {
        roleLabel: "Volunteer",
        helpdeskHref: "/dashboard/volunteer/support",
        groups: [
          {
            label: "Duty",
            items: [
              { href: "/dashboard/volunteer", label: "Overview", icon: "overview" },
              { href: "/dashboard/volunteer/shift", label: "Shifts and check-in", icon: "shift" },
              { href: "/dashboard/volunteer/attendance", label: "My attendance", icon: "calendar" },
              { href: "/dashboard/volunteer/messages", label: "Messages", icon: "messages" },
              { href: "/dashboard/volunteer/badge", label: "Accreditation badge", icon: "badge" },
              { href: "/dashboard/volunteer/checklist", label: "Station checklist", icon: "checklist" },
              { href: "/dashboard/volunteer/incidents", label: "Incident desk", icon: "incidents" },
              { href: "/dashboard/volunteer/sop", label: "Field manual", icon: "sop" },
              MY_BOOKINGS,
              MY_PAYMENTS,
            ],
          },
        ],
        menu: accountMenu("/dashboard/volunteer", "Profile and account", "Support", {
          href: "/dashboard/volunteer/application",
          label: "My application",
          icon: "registration",
        }),
      };
    case "INFLUENCER":
      return {
        roleLabel: "Media creator",
        helpdeskHref: "/dashboard/influencer/support",
        groups: [
          {
            label: "Campaign",
            items: [
              { href: "/dashboard/influencer", label: "Overview", icon: "overview" },
              { href: "/dashboard/influencer/pass", label: "Media pass", icon: "pass" },
              { href: "/dashboard/influencer/referrals", label: "Referral links", icon: "link" },
              { href: "/dashboard/influencer/payments", label: "Payout & payments", icon: "payment" },
              MY_BOOKINGS,
              // What they paid themselves (tourism bookings), not what the organisers pay them.
              { ...MY_PAYMENTS, label: "Payments I made" },
            ],
          },
        ],
        menu: accountMenu("/dashboard/influencer", "Profile and account", "PR and media desk", {
          href: "/dashboard/influencer/application",
          label: "My application",
          icon: "registration",
        }),
      };
    case "TEAM_CAPTAIN":
      return {
        roleLabel: "Team captain",
        helpdeskHref: "/dashboard/team/support",
        groups: [
          {
            label: "Team",
            items: [
              { href: "/dashboard/team", label: "Overview", icon: "overview" },
              { href: "/dashboard/team/roster", label: "Squad roster", icon: "users" },
              { href: "/dashboard/team/races", label: "Races & Payments", icon: "flag" },
              { href: "/tourism", label: "Tourism Packages", icon: "map" },
              MY_BOOKINGS,
              MY_PAYMENTS,
              COMMUNITIES,
              NEW_COMMUNITY,
            ],
          },
        ],
        menu: accountMenu("/dashboard/team", "Club profile", "Organizer desk"),
      };
    case "CORPORATE_MANAGER":
      return {
        roleLabel: "Corporate manager",
        helpdeskHref: "/dashboard/corporate/support",
        groups: [
          {
            label: "Company",
            items: [
              { href: "/dashboard/corporate", label: "Overview", icon: "overview" },
              { href: "/dashboard/corporate/roster", label: "Employee roster", icon: "users" },
              { href: "/dashboard/corporate/races", label: "Races & Payments", icon: "flag" },
              { href: "/dashboard/corporate/billing", label: "GST and billing", icon: "invoice" },
              { href: "/tourism", label: "Tourism Packages", icon: "map" },
              MY_BOOKINGS,
              MY_PAYMENTS,
              COMMUNITIES,
              NEW_COMMUNITY,
            ],
          },
        ],
        menu: accountMenu("/dashboard/corporate", "Company profile", "Corporate desk"),
      };
    case "SCHOOL_COORDINATOR":
      return {
        roleLabel: "School coordinator",
        helpdeskHref: "/dashboard/school/support",
        groups: [
          {
            label: "School",
            items: [
              { href: "/dashboard/school", label: "Overview", icon: "overview" },
              { href: "/dashboard/school/roster", label: "Student roster", icon: "users" },
              { href: "/dashboard/school/races", label: "Races & Payments", icon: "flag" },
              { href: "/tourism", label: "Tourism Packages", icon: "map" },
              MY_BOOKINGS,
              MY_PAYMENTS,
              COMMUNITIES,
              NEW_COMMUNITY,
            ],
          },
        ],
        menu: accountMenu("/dashboard/school", "School profile", "School desk"),
      };
    case "SPONSOR":
      return {
        roleLabel: "Sponsor",
        helpdeskHref: "/dashboard/sponsor/support",
        groups: [
          {
            label: "Partnership",
            items: [
              { href: "/dashboard/sponsor", label: "Overview", icon: "overview" },
              { href: "/dashboard/sponsor/deal", label: "Deal and messages", icon: "messages" },
              { href: "/dashboard/sponsor/payments", label: "Sponsorship payments", icon: "wallet" },
              { href: "/dashboard/sponsor/checklist", label: "Deliverables checklist", icon: "checklist" },
              { href: "/dashboard/sponsor/deliverables", label: "Offers and giveaways", icon: "deliverables" },
              MY_BOOKINGS,
              MY_PAYMENTS,
            ],
          },
        ],
        menu: accountMenu("/dashboard/sponsor", "Brand profile", "Sponsorship desk"),
      };
    case "VENDOR":
      return {
        roleLabel: "Expo vendor",
        helpdeskHref: "/dashboard/vendor/support",
        groups: [
          {
            label: "Expo",
            items: [
              { href: "/dashboard/vendor", label: "Overview", icon: "overview" },
              { href: "/dashboard/vendor/products", label: "My products", icon: "registration" },
              { href: "/dashboard/vendor/stalls", label: "Book a stall", icon: "stall" },
              { href: "/dashboard/vendor/stall", label: "My stall and move-in", icon: "flag" },
              { href: "/dashboard/vendor/compliance", label: "Food-safety compliance", icon: "checklist" },
              { href: "/dashboard/vendor/payments", label: "Payments and receipts", icon: "invoice" },
              { href: "/dashboard/vendor/messages", label: "Messages", icon: "messages" },
              MY_BOOKINGS,
              MY_PAYMENTS,
            ],
          },
        ],
        menu: accountMenu("/dashboard/vendor", "Business profile", "Expo desk"),
      };
    case "TOURISM_PARTNER":
      return {
        roleLabel: "Tourism partner",
        helpdeskHref: "/dashboard/tourism/support",
        groups: [
          {
            label: "Listings",
            items: [
              { href: "/dashboard/tourism", label: "Overview", icon: "overview" },
              { href: "/dashboard/tourism/packages", label: "Packages and listings", icon: "hotel" },
              { href: "/dashboard/tourism/bookings", label: "Bookings", icon: "bookings" },
              { href: "/dashboard/tourism/payments", label: "Payments", icon: "payment" },
              { href: "/dashboard/tourism/reviews", label: "Guest reviews", icon: "star" },
            ],
          },
        ],
        menu: accountMenu("/dashboard/tourism", "Partner profile", "Hospitality desk", MY_BOOKINGS, MY_PAYMENTS),
      };
    default:
      return {
        roleLabel: "Member",
        helpdeskHref: "/contact",
        groups: [
          {
            label: "Account",
            items: [
              { href: "/dashboard", label: "Overview", icon: "overview" },
              { href: registerPathForRole(role), label: "My registration", icon: "registration" },
              MY_BOOKINGS,
              MY_PAYMENTS,
            ],
          },
        ],
        menu: [{ href: "/contact", label: "Contact and help", icon: "help" }, HOME],
      };
  }
}

/** Overview routes match exactly; everything else also matches nested paths. */
export function isPortalActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  const roots = /^\/dashboard(\/(runner|volunteer|influencer|team|corporate|school|sponsor|vendor|tourism))?$/;
  if (roots.test(href)) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}
