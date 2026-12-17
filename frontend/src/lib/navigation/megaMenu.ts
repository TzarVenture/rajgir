import type { NavIconKey } from "./icons";
import type { NavStatus } from "./types";

/**
 * Header mega menus (main bar, row 2). Together they cover the whole project by journey stage:
 * Race > Participate > Training > Plan Your Trip > Community > Partners > Results > Media.
 * "Participate" is rendered from AUDIENCES ("I am a...") instead of columns.
 */
export interface MegaLink {
  title: string;
  description: string;
  href: string;
  icon: NavIconKey;
  status: NavStatus;
}

export interface MegaColumn {
  title: string;
  links: MegaLink[];
}

export interface MegaMenu {
  id: string;
  label: string;
  icon: NavIconKey;
  /** One line under the menu title: what this stage of the journey is about. */
  blurb: string;
  /** Render the "I am a..." audience grid instead of link columns. */
  audiences?: boolean;
  columns: MegaColumn[];
  featured: { title: string; description: string; href: string; cta: string };
}

const l = (title: string, href: string, icon: NavIconKey, description: string, status: NavStatus = "planned"): MegaLink => ({ title, href, icon, description, status });

export const MEGA_MENUS: MegaMenu[] = [
  {
    id: "race",
    label: "Race",
    icon: "flag",
    blurb: "Distances, course route and race essentials.",
    columns: [
      {
        title: "The race",
        links: [
          l("Race categories", "/#categories", "flag", "42.2K, 21.1K, 10K, 5K and 3K with fees and cut-offs.", "live"),
          l("Course & route", "/#course", "map", "Interactive route map, elevation and aid stations.", "live"),
          l("How registration works", "/#how", "calendar", "Step-by-step from sign-up to race day.", "live"),
          l("FAQ", "/#faq", "faq", "Answers to common runner and event questions.", "live"),
        ],
      },
    ],
    featured: { title: "Ready to run?", description: "Pick your distance and register in minutes.", href: "/how-it-works/runner", cta: "Register as a runner" },
  },
  {
    id: "participate",
    label: "Participate",
    icon: "users",
    blurb: "Tell us who you are and we will show you the way.",
    audiences: true,
    columns: [],
    featured: { title: "New here? See how it works", description: "A step-by-step flow for every kind of participant.", href: "/how-it-works", cta: "How it works" },
  },
  {
    id: "train",
    label: "Training",
    icon: "training",
    blurb: "Plans, calculators and nutrition guidance to get race-ready.",
    columns: [
      {
        title: "Plans & tools",
        links: [
          l("Training plans & stretching", "/training", "calendar", "Distance plans, warm-up and recovery routines.", "live"),
          l("Pace & BMI calculators", "/training#calculators", "calculator", "Goal time splits and healthy range checks.", "live"),
          l("Nutrition & hydration", "/training#nutrition", "food", "Daily and race-week fuelling guidance.", "live"),
        ],
      },
    ],
    featured: { title: "Your race, your plan", description: "Sign in to follow a plan on your runner dashboard.", href: "/dashboard/runner/training", cta: "Open my training plan" },
  },
  {
    id: "trip",
    label: "Plan Your Trip",
    icon: "compass",
    blurb: "Book stays, travel and explore Rajgir around race weekend.",
    columns: [
      {
        title: "Stay & travel",
        links: [
          l("Stays & packages", "/tourism#stays", "hotel", "Book verified hotels and race-weekend packages.", "live"),
          l("Transfers & guided tours", "/tourism#transport", "taxi", "Shuttles, local cabs and heritage tours.", "live"),
          l("Getting here", "/tourism#travel", "train", "Patna, Gaya and Rajgir travel routes.", "live"),
        ],
      },
      {
        title: "Explore Rajgir",
        links: [
          l("Temples & heritage", "/tourism#sights", "landmark", "Ancient Buddhist and Jain sites.", "live"),
          l("Adventure & local food", "/tourism#adventure", "mountain", "Ropeway, glass bridge and restaurants.", "live"),
          l("Emergency services", "/tourism#emergency", "sos", "Hospitals, police and helplines.", "live"),
        ],
      },
    ],
    featured: { title: "Make it a trip", description: "Bookable hotels, transport and temple visits in one place.", href: "/tourism", cta: "Open the tourism guide" },
  },
  {
    id: "experience",
    label: "Community",
    icon: "community",
    blurb: "Running clubs and participant guides around the marathon.",
    columns: [
      {
        title: "Community",
        links: [
          l("Running clubs", "/community", "users", "Find and join clubs, or manage yours.", "live"),
          l("How each role works", "/how-it-works", "community", "Step-by-step guide for every participant.", "live"),
        ],
      },
    ],
    featured: { title: "Run with others", description: "Discover running clubs and train together for race day.", href: "/community", cta: "Explore the community" },
  },
  {
    id: "partners",
    label: "Partners",
    icon: "handshake",
    blurb: "Sponsors, expo vendors, tourism partners and creators.",
    columns: [
      {
        title: "Partner with Rajgir",
        links: [
          l("Become a sponsor", "/how-it-works/sponsor", "handshake", "Register your brand and submit offers or giveaways.", "live"),
          l("Book an expo stall", "/how-it-works/vendor", "store", "Expo and food-stall registration.", "live"),
          l("Become a tourism partner", "/how-it-works/tourism", "hotel", "List stays, transport and heritage tours.", "live"),
          l("Creator programme", "/how-it-works/influencer", "camera", "Campaigns for influencers and creators.", "live"),
        ],
      },
    ],
    featured: { title: "Partner with Rajgir", description: "Reach thousands of runners, families and visitors.", href: "/how-it-works", cta: "Explore partnerships" },
  },
  {
    id: "results",
    label: "Results",
    icon: "trophy",
    blurb: "Leaderboards, finisher certificates, race photos and videos.",
    columns: [
      {
        title: "Race results",
        links: [
          l("Leaderboards", "/results#leaderboards", "trophy", "Overall, gender and age-group rankings.", "live"),
          l("Certificates", "/results/certificates", "certificate", "Find your result and print your certificate.", "live"),
          l("Race photos", "/results#photos", "photos", "Race-day photos and bib search.", "live"),
          l("Race videos", "/results#videos", "video", "Finish-line and highlight videos.", "live"),
        ],
      },
    ],
    featured: { title: "Find your result", description: "Search by bib number once the race is finished.", href: "/results", cta: "Open results" },
  },
  {
    id: "media",
    label: "Media",
    icon: "camera",
    blurb: "Press releases, community highlights, photos and press kit.",
    columns: [
      {
        title: "Photos, video & press",
        links: [
          l("Press releases", "/media#press", "news", "Official announcements and statements.", "live"),
          l("Community (YouTube & IG)", "/media#community", "video", "Creator reels, videos and runner photos.", "live"),
          l("Official photos & videos", "/media#photos", "photos", "Official event photography and films.", "live"),
          l("Press kit & downloads", "/media#press-kit", "download", "Logos, fact sheets and media assets.", "live"),
        ],
      },
    ],
    featured: { title: "Explore event media", description: "Browse official photos, videos, community highlights and press coverage.", href: "/media", cta: "Open media" },
  },
];

/** Links that stay visible in the utility bar. */
export const UTILITY_LINKS: { title: string; href: string }[] = [
  { title: "How it works", href: "/how-it-works" },
  { title: "FAQ", href: "/#faq" },
  { title: "Support", href: "/contact" },
];
