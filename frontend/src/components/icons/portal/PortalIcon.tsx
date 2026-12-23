import type { ReactNode, SVGProps } from "react";

/**
 * Bespoke icon set for the member portal (no icon library).
 *
 * Grid: 24px, 1.5px stroke, round caps and joins. Every glyph has a quiet base drawn in `currentColor` and one
 * small "accent" part (class `ic-a` = accent stroke, `ic-f` = accent fill). By default the accent is also
 * `currentColor`; inside an active nav item `--ic-accent` is set to the brand red, which gives the set its
 * signature. The shapes come from the race world (course line, bib, splits, finish gate) instead of office metaphors.
 */

const A = "ic-a";
const F = "ic-f";

const GLYPHS = {
  // Navigation and modules
  overview: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.8" />
      <rect x="13" y="4" width="7" height="7" rx="1.8" className={A} />
      <rect x="4" y="13" width="7" height="7" rx="1.8" />
      <rect x="13" y="13" width="7" height="7" rx="1.8" />
    </>
  ),
  bib: (
    <>
      <rect x="5" y="4" width="14" height="16" rx="2.5" />
      <path d="M8.5 12.5h7M8.5 16h4" />
      <circle className={F} cx="8" cy="7.4" r="1" />
      <circle className={F} cx="16" cy="7.4" r="1" />
    </>
  ),
  splits: (
    <>
      <path d="M4.5 7l5 5-5 5M11.5 7l5 5-5 5" />
      <path className={A} d="M20 8v8" />
    </>
  ),
  medical: (
    <>
      <path d="M3.5 13h4l2-4.5 3.2 8 2-3.5h5.8" />
      <path className={A} d="M12 3.5v3.5M10.2 5.2h3.6" />
    </>
  ),
  training: (
    <>
      <path d="M4.5 16.5a7.5 7.5 0 0 1 15 0M4 20h16" />
      <path className={A} d="M12 16.5l3.6-5" />
      <circle className={F} cx="12" cy="16.5" r="1.5" />
    </>
  ),
  invoice: (
    <>
      <path d="M6 3.5h12v17l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4z" />
      <path d="M9 8.5h6M9 12h6" />
      <path className={A} d="M9 15.5h3" />
    </>
  ),
  flag: (
    <>
      <path d="M5 20V10a7 7 0 0 1 14 0v10M3.5 20h17" />
      <path className={A} d="M8.5 12.5h7" />
    </>
  ),
  community: (
    <>
      <circle cx="8.8" cy="12" r="4.6" />
      <circle cx="15.2" cy="12" r="4.6" />
      <circle className={F} cx="12" cy="12" r="1.3" />
    </>
  ),
  bell: (
    <>
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" />
      <path className={A} d="M10 20.5a2 2 0 0 0 4 0" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="8.5" r="3.6" />
      <path d="M4.8 20c.5-4 3.4-6 7.2-6s6.7 2 7.2 6" />
      <circle className={F} cx="18.6" cy="5.4" r="1.5" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.6a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1.1.9-1.1 1.8" />
      <circle className={F} cx="12" cy="16.7" r="1" />
    </>
  ),
  home: (
    <>
      <path d="M4.5 10.5L12 4.5l7.5 6V19.5h-15z" />
      <path className={A} d="M10 19.5v-5h4v5" />
    </>
  ),
  shift: (
    <>
      <circle cx="12" cy="13.5" r="7" />
      <path d="M10 3.5h4M18 7l1.3-1.3" />
      <path className={A} d="M12 13.5V9.5" />
    </>
  ),
  badge: (
    <>
      <path d="M9 3.5v4M15 3.5v4" />
      <rect x="6" y="7.5" width="12" height="13" rx="2.2" />
      <path d="M9.5 18h5" />
      <circle className={F} cx="12" cy="12.8" r="2" />
    </>
  ),
  checklist: (
    <>
      <rect x="4.8" y="12" width="4.4" height="4.4" rx="1" />
      <path d="M12.5 7.2H19M12.5 14.2H19" />
      <path className={A} d="M4.8 7.4l1.7 1.7 2.8-3.2" />
    </>
  ),
  incidents: (
    <>
      <path d="M12 4l9 15.5H3z" />
      <path className={A} d="M12 10v4" />
      <circle className={F} cx="12" cy="16.9" r=".95" />
    </>
  ),
  sop: (
    <>
      <path d="M6 4h11a1.5 1.5 0 0 1 1.5 1.5V20H7.5A1.5 1.5 0 0 1 6 18.5z" />
      <path d="M9.5 8.5h6" />
      <path className={A} d="M9.5 12.5h4" />
    </>
  ),
  registration: (
    <>
      <rect x="5.5" y="5" width="13" height="15.5" rx="2" />
      <path d="M9 5V4h6v1M9 15.8h4" />
      <path className={A} d="M9 12h6" />
    </>
  ),
  pass: (
    <>
      <path d="M10 3.5h4" />
      <rect x="5" y="6" width="14" height="14" rx="2.5" />
      <circle className={A} cx="12" cy="13.4" r="2.5" />
    </>
  ),
  deliverables: (
    <>
      <path d="M4.5 8L12 4l7.5 4v8.5L12 20.5l-7.5-4z" />
      <path className={A} d="M4.5 8l7.5 4 7.5-4M12 12v8.5" />
    </>
  ),
  brand: (
    <>
      <path d="M11.5 3.5c.8 4.4 2.4 6 6.8 6.8-4.4.8-6 2.4-6.8 6.8-.8-4.4-2.4-6-6.8-6.8 4.4-.8 6-2.4 6.8-6.8z" />
      <circle className={F} cx="18.2" cy="18" r="1.5" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="9" r="3" />
      <path d="M3.5 19c.4-3.3 2.8-5 5.5-5s5.1 1.7 5.5 5" />
      <path className={A} d="M15.5 6.3a3 3 0 0 1 0 5.4M17 14.4c2 .5 3.3 2.2 3.5 4.6" />
    </>
  ),
  userplus: (
    <>
      <circle cx="10" cy="9" r="3.5" />
      <path d="M3.5 19.5c.5-3.6 3.2-5.5 6.5-5.5 1.6 0 2.7.4 3.7 1" />
      <path className={A} d="M18 14v6M15 17h6" />
    </>
  ),
  building: (
    <>
      <path d="M5.5 20V5.5A1.5 1.5 0 0 1 7 4h7a1.5 1.5 0 0 1 1.5 1.5V20M3.5 20h17M15.5 10.5H18a1.5 1.5 0 0 1 1.5 1.5v8" />
      <path className={A} d="M9 8.5h1M12 8.5h1M9 12h1M12 12h1" />
    </>
  ),
  school: (
    <>
      <path d="M12 4l9 4.5-9 4.5-9-4.5z" />
      <path d="M6.5 11v4.5c0 1.4 2.5 2.7 5.5 2.7s5.5-1.3 5.5-2.7V11" />
      <path className={A} d="M21 8.5v5" />
    </>
  ),
  stall: (
    <>
      <path d="M4 9.5l1.5-5h13l1.5 5a2.7 2.7 0 0 1-5.3 0 2.7 2.7 0 0 1-5.4 0A2.7 2.7 0 0 1 4 9.5z" />
      <path d="M5.5 12.5V20h13v-7.5" />
      <path className={A} d="M10 20v-4.5h4V20" />
    </>
  ),
  hotel: (
    <>
      <path d="M3.5 19V6M3.5 15.5h17V19M12 15.5v-3a2 2 0 0 1 2-2h4a2.5 2.5 0 0 1 2.5 2.5v2.5" />
      <path className={A} d="M6.5 15.5v-3a1.5 1.5 0 0 1 1.5-1.5h2.5a1.5 1.5 0 0 1 1.5 1.5v3" />
    </>
  ),
  bookings: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2.5" />
      <path d="M8 3.5v3.5M16 3.5v3.5M4 10h16" />
      <path className={A} d="M9 15l2 2 4-4" />
    </>
  ),
  payment: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2.2" />
      <path d="M3.5 10h17" />
      <path className={A} d="M7.5 14.5h4" />
    </>
  ),
  star: (
    <>
      <path d="M12 3.8l2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z" />
      <circle className={F} cx="12" cy="12" r="1.1" />
    </>
  ),
  sos: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path className={A} d="M12 7.5v5.2" />
      <circle className={F} cx="12" cy="16.2" r="1" />
    </>
  ),
  certificate: (
    <>
      <circle cx="12" cy="9.5" r="5.5" />
      <path d="M9 14.2L8 20.5l4-2 4 2-1-6.3" />
      <circle className={F} cx="12" cy="9.5" r="1.8" />
    </>
  ),
  media: (
    <>
      <path d="M4 10v4h3l7 4V6l-7 4z" />
      <path className={A} d="M17.5 9.5a3.5 3.5 0 0 1 0 5" />
    </>
  ),

  // Interface glyphs
  arrow: <path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5" />,
  check: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path className={A} d="M8.5 12.3l2.4 2.4 4.6-5" />
    </>
  ),
  chevron: <path d="M9 6l6 6-6 6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path className={A} d="M20 20l-4.4-4.4" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h10" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  logout: <path d="M10 5H6.5A1.5 1.5 0 0 0 5 6.5v11A1.5 1.5 0 0 0 6.5 19H10M14 8l4 4-4 4M18 12H9.5" />,
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2.5" />
      <path d="M8 3.5v3.5M16 3.5v3.5M4 10h16" />
      <circle className={F} cx="9" cy="14.5" r="1" />
    </>
  ),
  pin: (
    <>
      <path d="M12 20.5s6-5.2 6-10a6 6 0 0 0-12 0c0 4.8 6 10 6 10z" />
      <circle className={F} cx="12" cy="10.5" r="2" />
    </>
  ),
  messages: (
    <>
      <path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-4 3.5v-3.5h0a1.5 1.5 0 0 1-1.5-1.5z" />
      <path className={A} d="M8.5 9.5h7M8.5 12.5h4.5" />
    </>
  ),
  wallet: (
    <>
      <path d="M4.5 7.5a2 2 0 0 1 2-2h10.5v3" />
      <rect x="4.5" y="8.5" width="15" height="11" rx="2" />
      <circle className={F} cx="16" cy="14" r="1.2" />
    </>
  ),
  lock: (
    <>
      <rect x="5.5" y="10.5" width="13" height="9.5" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
      <circle className={F} cx="12" cy="15.2" r="1.2" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v10M8 10.5l4 4 4-4" />
      <path className={A} d="M5 19.5h14" />
    </>
  ),
  signout: (
    <>
      <path d="M10 4.5H6.5A1.5 1.5 0 0 0 5 6v12a1.5 1.5 0 0 0 1.5 1.5H10" />
      <path className={A} d="M14 8.5l3.5 3.5-3.5 3.5M17.5 12H9.5" />
    </>
  ),
  alert: (
    <>
      <path d="M12 4.2l8.2 14.3H3.8z" />
      <path className={A} d="M12 10v4" />
      <circle className={F} cx="12" cy="16.6" r="0.9" />
    </>
  ),
  print: (
    <>
      <path d="M7 9V4.5h10V9M7 17H4.5v-6.5a1.5 1.5 0 0 1 1.5-1.5h12a1.5 1.5 0 0 1 1.5 1.5V17H17" />
      <rect x="7" y="14" width="10" height="5.5" rx="1" />
      <path className={A} d="M9.5 17h5" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type PortalIconName = keyof typeof GLYPHS;

/** Unknown keys render a neutral waypoint mark rather than a stock icon. */
const FALLBACK: ReactNode = (
  <>
    <circle cx="12" cy="12" r="7.5" />
    <circle className={F} cx="12" cy="12" r="2" />
  </>
);

export function hasPortalIcon(name: string): name is PortalIconName {
  return name in GLYPHS;
}

interface PortalIconProps extends Omit<SVGProps<SVGSVGElement>, "name"> {
  name: string;
  size?: number;
  title?: string;
}

export function PortalIcon({ name, size = 20, title, className, ...rest }: PortalIconProps) {
  const glyph = hasPortalIcon(name) ? GLYPHS[name] : FALLBACK;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={["pt-icon", className].filter(Boolean).join(" ")}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      {glyph}
    </svg>
  );
}
