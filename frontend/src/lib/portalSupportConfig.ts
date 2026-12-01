import type { SupportFaq } from "@/lib/supportData";

export interface PortalSupportConfig {
  badge: string;
  title: string;
  subtitle: string;
  backHref: string;
  deskEmail: string;
  deskPhone: string;
  slaNote: string;
  topics: { id: string; label: string }[];
  categories: { id: string; label: string }[];
  faqs: SupportFaq[];
}

export const PORTAL_SUPPORT_CONFIGS: Record<
  "team" | "corporate" | "school" | "sponsor" | "vendor" | "tourism",
  PortalSupportConfig
> = {
  team: {
    badge: "Team & Club Helpdesk",
    title: "Team & Running Club Support",
    subtitle: "Help with squad rosters, bulk CSV/Excel uploads, 50+ runner quota appeals, runner logins, and expo kit pickup.",
    backHref: "/dashboard/team",
    deskEmail: "teams@rajgirmarathon.com",
    deskPhone: "+91 6112 255 101",
    slaNote: "Replies within 4 business hours",
    topics: [
      { id: "ROSTER_UPLOAD", label: "Squad Roster & Bulk Excel Upload" },
      { id: "QUOTA_APPEAL", label: "50+ Runner Quota Appeal" },
      { id: "RUNNER_LOGIN", label: "Runner Login / Password Issue" },
      { id: "KIT_PICKUP", label: "Group Bib & Expo Kit Pickup" },
      { id: "OTHER", label: "Other Club Inquiry" },
    ],
    categories: [
      { id: "all", label: "All Topics" },
      { id: "roster", label: "Roster & Quotas" },
      { id: "expo", label: "Bibs & Expo" },
    ],
    faqs: [
      {
        id: "team-1",
        category: "roster",
        categoryLabel: "Roster & Quotas",
        question: "How do I add more than 50 runners to my running club?",
        answer: "Open Squad Roster & Add Runners and click 'Appeal for 50+ Limit'. Once Race Admin approves your requested quota, you can immediately add more runners.",
      },
      {
        id: "team-2",
        category: "roster",
        categoryLabel: "Roster & Quotas",
        question: "How do club runners log into their own dashboard?",
        answer: "Every runner added through your roster receives an individual login with the email and initial password you set (or auto-generated). Once they update their password, it stays private to them.",
      },
      {
        id: "team-3",
        category: "expo",
        categoryLabel: "Bibs & Expo",
        question: "Can a team captain collect race kits on behalf of squad members?",
        answer: "Yes, authorized team captains can coordinate bulk expo pickup at the Rajgir Convention Centre by presenting the roster sheet and government photo ID.",
      },
    ],
  },
  corporate: {
    badge: "Corporate Helpdesk",
    title: "Corporate Contingent Support",
    subtitle: "Assistance with employee bulk onboarding, GST invoicing, 50+ quota appeals, and corporate wellness logistics.",
    backHref: "/dashboard/corporate",
    deskEmail: "corporate@rajgirmarathon.com",
    deskPhone: "+91 6112 255 102",
    slaNote: "Priority corporate response within 3 hours",
    topics: [
      { id: "ROSTER_UPLOAD", label: "Employee Roster & CSV/Excel Upload" },
      { id: "GST_BILLING", label: "GST Invoice & Corporate Billing" },
      { id: "QUOTA_APPEAL", label: "50+ Employee Quota Appeal" },
      { id: "KIT_PICKUP", label: "Corporate Expo Kit Collection" },
      { id: "OTHER", label: "Other Corporate Inquiry" },
    ],
    categories: [
      { id: "all", label: "All Topics" },
      { id: "onboarding", label: "Employee Onboarding" },
      { id: "billing", label: "GST & Billing" },
    ],
    faqs: [
      {
        id: "corp-1",
        category: "onboarding",
        categoryLabel: "Employee Onboarding",
        question: "Can we auto-generate passwords for 50 employees during Excel import?",
        answer: "Yes. Upload your Excel/CSV sheet in Employee Roster & Upload and click 'Auto-fill empty passwords' before importing. Each employee can log in and reset their password afterwards.",
      },
      {
        id: "corp-2",
        category: "billing",
        categoryLabel: "GST & Billing",
        question: "How do we update our company GSTIN and billing contact?",
        answer: "Go to GST & Billing or Company Profile & Settings in your sidebar to update your GSTIN, company address, and coordinator details.",
      },
    ],
  },
  school: {
    badge: "School & College Helpdesk",
    title: "School & College Coordinator Support",
    subtitle: "Support for student roster uploads, parent/guardian consent rules, age eligibility, and 50+ contingent appeals.",
    backHref: "/dashboard/school",
    deskEmail: "schools@rajgirmarathon.com",
    deskPhone: "+91 6112 255 103",
    slaNote: "Replies within 4 business hours",
    topics: [
      { id: "STUDENT_UPLOAD", label: "Student Roster & Excel Upload" },
      { id: "CONSENT", label: "Guardian Consent & Age Eligibility" },
      { id: "QUOTA_APPEAL", label: "50+ Student Quota Appeal" },
      { id: "KIT_PICKUP", label: "School Contingent Kit Pickup" },
      { id: "OTHER", label: "Other School Inquiry" },
    ],
    categories: [
      { id: "all", label: "All Topics" },
      { id: "students", label: "Student Roster" },
      { id: "compliance", label: "Consent & Age Rules" },
    ],
    faqs: [
      {
        id: "sch-1",
        category: "compliance",
        categoryLabel: "Consent & Age Rules",
        question: "What are the minimum age rules for school students?",
        answer: "3 KM Fun Run (6+ yrs), 5 KM (10+ yrs), 10 KM (14+ yrs), and 21.1 KM / 42.2 KM (18+ yrs) calculated on race day.",
      },
      {
        id: "sch-2",
        category: "students",
        categoryLabel: "Student Roster",
        question: "Can we edit or remove a student before Bib allotment?",
        answer: "Yes. Use the Edit or Delete button next to any student in Student Roster & Upload. Once Admin allots a Bib or marks Kit Pickup, deletions are locked.",
      },
    ],
  },
  sponsor: {
    badge: "Sponsorship Desk",
    title: "Sponsor & Brand Partner Support",
    subtitle: "Dedicated assistance for brand deliverables, logo placements, VIP passes, and race-day activation booths.",
    backHref: "/dashboard/sponsor",
    deskEmail: "sponsors@rajgirmarathon.com",
    deskPhone: "+91 6112 255 104",
    slaNote: "Dedicated account manager reply within 3 hours",
    topics: [
      { id: "DELIVERABLES", label: "Brand Deliverables & Logo Assets" },
      { id: "PASSES", label: "VIP / Hospitality Passes" },
      { id: "ACTIVATION", label: "Expo & Race-Day Booth Setup" },
      { id: "OTHER", label: "Other Sponsorship Inquiry" },
    ],
    categories: [
      { id: "all", label: "All Topics" },
      { id: "brand", label: "Deliverables & Branding" },
      { id: "passes", label: "Passes & Booth" },
    ],
    faqs: [
      {
        id: "sp-1",
        category: "brand",
        categoryLabel: "Deliverables & Branding",
        question: "Where do we submit high-resolution logos for race bibs and arches?",
        answer: "Raise a ticket here with your vector asset link (SVG/PDF/AI) or update your Brand Profile & Settings.",
      },
    ],
  },
  vendor: {
    badge: "Expo Vendor Desk",
    title: "Expo & Stall Vendor Support",
    subtitle: "Help with expo stall allocation, power/table requirements, FSSAI compliance, and load-in timings.",
    backHref: "/dashboard/vendor",
    deskEmail: "expo@rajgirmarathon.com",
    deskPhone: "+91 6112 255 105",
    slaNote: "Replies within 4 business hours",
    topics: [
      { id: "STALL", label: "Stall Allocation & Layout" },
      { id: "POWER_SETUP", label: "Power, Tables & Logistics" },
      { id: "COMPLIANCE", label: "FSSAI / Safety Compliance" },
      { id: "OTHER", label: "Other Vendor Inquiry" },
    ],
    categories: [
      { id: "all", label: "All Topics" },
      { id: "stall", label: "Stall & Setup" },
      { id: "compliance", label: "Compliance" },
    ],
    faqs: [
      {
        id: "ven-1",
        category: "stall",
        categoryLabel: "Stall & Setup",
        question: "When does expo vendor load-in begin?",
        answer: "Load-in opens the evening before Expo Day 1 at Rajgir Convention Centre. Exact bay numbers are shared once your vendor status is approved.",
      },
    ],
  },
  tourism: {
    badge: "Hospitality & Tourism Desk",
    title: "Hospitality & Tourism Partner Support",
    subtitle: "Assistance with partner property listings, runner discount codes, shuttle coordination, and approval status.",
    backHref: "/dashboard/tourism",
    deskEmail: "hospitality@rajgirmarathon.com",
    deskPhone: "+91 6112 255 106",
    slaNote: "Replies within 4 business hours",
    topics: [
      { id: "LISTING", label: "Property Listing & Verification" },
      { id: "DISCOUNT", label: "Runner Discount Codes & Packages" },
      { id: "TRANSPORT", label: "Race-Morning Shuttle Coordination" },
      { id: "OTHER", label: "Other Hospitality Inquiry" },
    ],
    categories: [
      { id: "all", label: "All Topics" },
      { id: "listing", label: "Listings & Offers" },
      { id: "logistics", label: "Shuttles & Logistics" },
    ],
    faqs: [
      {
        id: "tour-1",
        category: "listing",
        categoryLabel: "Listings & Offers",
        question: "How do runners redeem our hotel or tour discount?",
        answer: "Set your discount offering in Listing & Runner Offers and Partner Profile & Settings; approved offers are featured to registered outstation runners.",
      },
    ],
  },
};
