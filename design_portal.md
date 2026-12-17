# Rajgir Marathon: Member Portal Design (addendum to design_final.md)

Applies to everything under `/dashboard`. Inherits `design_final.md` (Inter 400/500/600, one red accent, 8/12px radii, 4px grid, reduced-motion rules). This file only adds what a working portal needs. Theme code: `(site)/portal-theme.css`, scope `.pt`. Coming Soon files are never touched.

**One line:** a race-control console. Quiet surfaces, dense readable data, and one memorable object: the race journey line.

## Frame
- Dark rail (`--pt-rail #14141A`, 256px, collapses to 72px; drawer below 1024px). Light canvas (`--pt-canvas #F6F6F8`), white cards with a 1px hairline.
- 60px top bar: breadcrumbs on the left; on the right page search (Ctrl K), race countdown (plain text, 1280px and up), notifications, then the account chip (avatar, first name, role). The account menu (`PortalAccountMenu`) holds notifications, the role's profile and support pages, Marathon home and Sign out; its items come from `menu` in `lib/navigation/portalNav.ts`. The sidebar holds what the person does in the portal, marks the current page, and keeps its collapse control in its foot. The signed-in person is shown only in the top-right account chip. The public site header is not shown in the portal.
- Content max width 1280px. Page header = title, one line of context, status badges, at most two actions (one primary).
- Nav is grouped per role (data in `lib/navigation/portalNav.ts`). Labels are short, sentence case, named by what the person does.

## Colour
Tokens only. Red is for the primary action, the active nav marker, the current journey step and key numbers. Status colours (ok / warn / info / err) appear only inside `StatusBadge`.

## Type
Inter, tabular numerals for every figure. Page title 24/32 semibold. Card title 15/24 semibold. Body 15/24. Table and meta 13/20. Barlow and Manrope are not used in the portal.

## Icons
Bespoke set, no library: `components/icons/portal/PortalIcon.tsx`. 24px grid, 1.5px stroke, round caps. Each glyph has a quiet base and one accent part that turns red on the active nav item. Unknown keys fall back to a plain waypoint mark. Stock `react-icons` are not used in portal pages.

## Components (`components/portal/primitives.tsx`)
`PageHeader`, `Panel`, `KpiTile`, `StatusBadge`, `DataTable`, `DefinitionList`, `ActionRow`, `Skeleton`, and the signature **`Journey`**: the person's progress as a course line with waypoints (done = red, current = pulsing ring, next = dashed).

**Runner overview** (`/dashboard/runner`) is state-driven, not a dashboard of tiles. One dark "Up next" panel (`UpNextPanel`, decided by `lib/runnerStage.ts`) holds the single most useful action for the runner's stage: pay, confirm medical, collect kit, see result, or "all set". Beside it sit the bib stub and the race-day facts (or the result after the race). The journey is `CourseLine` (`components/portal/CourseLine.tsx`): the route to race day drawn as one straight line with waypoints and a flag at the finish, solid red where done, dotted ahead, a ringed marker on the current step; on phones only the current step is named. No status badges, no repeated profile data, no shortcuts that the sidebar already has.

## States
Loading uses skeletons, not spinners. Empty states say what to do next. Errors say what went wrong and how to fix it, without apologising. "Pending approval" is a banner above the page, never a blocked screen.

## Motion
One moving thing: the current journey step pulses. Hover and focus transitions are 150ms. Everything stops under `prefers-reduced-motion`.

## Rollout
1. Foundations, icons, shell, runner overview (done).
2. Remaining runner pages, notifications, communities.
3. Volunteer, influencer, team / corporate / school, sponsor, vendor, tourism.
4. Admin console (separate shell, later).

## Checklist per page
- [ ] No `font-black`, no Barlow, no hard-coded hex
- [ ] Custom icons only
- [ ] Works at 375px, 768px, 1280px with no horizontal scroll
- [ ] Keyboard path and visible focus
- [ ] Loading, empty and error states exist
