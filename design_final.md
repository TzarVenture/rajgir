# Rajgir Marathon: Final Design System (v3)

Replaces `design.md` and `designn.md` for the real site. The Coming Soon pages are **not** part of this and are never changed.

**One line:** calm, compact, content-first. One font, one accent colour, little text, motion only where it explains something.

## Before and now
| Before | Now |
|---|---|
| Barlow Condensed, 50-78px, black weight, ALL CAPS | Inter, 32-48px max, semibold, sentence case |
| `py-20` sections, 660px hero, alternating white/grey bands | `py-12` sections, ~480px hero, hairline dividers |
| Frosted cards on photos, big shadows, gradients everywhere | Flat cards, 1px border, one soft shadow, one accent |
| Paragraphs under every heading | One short line, or none |
| 3-row header (utility bar, logo+search, mega menu) | One 60px row |

## 1. Typography
Font: **Inter** (already loaded site-wide). Weights **400 / 500 / 600** only. No `font-black`, no all-caps except 11px labels.

| Role | Size / line-height | Weight |
|---|---|---|
| Hero h1 | 48 / 52 (36 / 40 on phones) | 600, tracking -0.02em |
| Section h2 | 24 / 32 | 600 |
| Card title | 16 / 24 | 600 |
| Body | 15 / 24 | 400 |
| Small, meta | 13 / 20 | 400-500 |
| Label | 11 / 16, uppercase, +0.06em | 600 |

## 2. Colour (tokens, no hard-coded hex in components)
| Token | Value | Use |
|---|---|---|
| `--rd-bg` | `#FFFFFF` | page |
| `--rd-soft` | `#F7F7F8` | quiet panels |
| `--rd-line` | `#E8E8EC` | all borders and dividers |
| `--rd-ink` | `#16161A` | headings, primary text |
| `--rd-text` | `#4A4A55` | body |
| `--rd-mute` | `#7B7B88` | meta |
| `--rd-accent` | `#E31B23` | primary buttons, links, key numbers (the **only** accent) |
| `--rd-accent-soft` | `#FDECEC` | accent tint (chips, hover) |
| `--rd-gold` | `#C78A12` | tiny highlights only (one badge, one dot) |
Contrast: ink/text on white is AA or better; white on accent is 4.9:1.

## 3. Spacing and layout
4px grid. Content width **1120px**. Section padding **48px** desktop, **32px** phone. Card padding 16-20px, gaps 12-16px. Hero max height ~480px. No full-viewport sections. No alternating colour bands: sections are separated by space and a hairline.

## 4. Shape and depth
Radius **8px** (buttons, inputs), **12px** (cards, images). Borders 1px `--rd-line`. One shadow: `0 1px 2px rgba(22,22,26,.04), 0 4px 16px rgba(22,22,26,.06)`, used on hover only.

## 5. Components
- **Button:** 40px high, 8px radius, 14px medium. Primary = accent fill; Secondary = white with line border; Ghost = text. Hover = 1 step darker, no lift.
- **Card:** white, 1px line, 12px radius, hover border darkens.
- **Chip:** 28px, 13px text, line border, accent-soft on hover.
- **Header:** keeps its current three-row structure (see section 7); only colour and finish are refined.
- **Footer:** (later phase) one compact block: logo and a line, 3 link groups, contact, socials, one legal row.

## 6. Motion and animated assets
Motion explains, never decorates. 150-250ms ease-out for hover; 500-700ms for entrances; everything stops under `prefers-reduced-motion`.
- **Route line** (hero): the course path draws itself, then a dot runs along it with a soft pulse.
- **Course line:** in the hero tile and the heritage course map, the route draws itself and a dot runs along it; markers pop in.
- **Counters:** numbers count up once on scroll.
- **Reveal:** content rises 12px and fades in once. No parallax, no Ken Burns, no marquees beyond the partner strip.
All are inline SVG + CSS: no libraries, no files to download.

## 7. Homepage (logged out): scope and rules
Applies to the logged-out homepage only. Everything below is restyled, none of it removed.
- **Header: structure is frozen** (utility bar, logo + search + Log in / Sign up, mega menu row). Only colour and finish change: neutral hairline borders, Inter, sentence-case menu links with a quiet hover underline. Done with CSS scoped to the page, so other pages keep their header.
- **Hero: elements are kept** (Registrations open + date, headline, one line, countdown, Register now, Explore Rajgir, distance chips, the four role tiles Volunteer / Sponsor / Tourism / Vendor). Layout: one wide photo tile; the four role tiles become a row of four compact cards overlapping its lower edge. An animated course line draws itself in the tile.
- **Sections below the hero (restructured around the platform, PRD-driven):** facts ticker, search, event numbers, **Roles hub** (pick a role, see what you get and the dashboard you land on; replaces the six journey cards), **How it works** (4 steps), **Platform features** (what is live, plus a "Coming soon" strip for unbuilt PRD modules), **Race categories** (distance strip + detail card), heritage course map, **Race weekend** timeline (replaces the amenities grid), clubs, partners, stories, **FAQ**, closing CTA with newsletter. Each uses the type scale, 48px spacing, flat cards and one accent; role colours are used only inside the roles hub and weekend cards. Unbuilt features are never shown as live.
- **Footer:** unchanged for now (shared with other pages).

## 8. Rollout and rules
Phase 1 (done first): tokens, homepage, home header and footer. Phase 2: registration flows. Phase 3: dashboards and admin. Rules: tokens only; no `font-black`; no section above 48px padding; max one accent colour per view; every animation has a reduced-motion state; Coming Soon files (`layout.tsx`, `globals.css`, `tailwind-built.css`, middleware, gate) are never touched. Theme code lives in `(site)/site-theme.css` under the `.rd` scope.

## 9. Acceptance checklist
- [ ] Largest heading <= 48px, none heavier than 600
- [ ] Hero + numbers visible within one 900px screen
- [ ] Only brand red as accent; contrast AA
- [ ] 375px phone and 1280px desktop both clean, no horizontal scroll
- [ ] Reduced motion shows the final state with no movement
- [ ] Coming Soon pages unchanged
