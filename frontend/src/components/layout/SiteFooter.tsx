"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FaFacebookF, FaInstagram, FaYoutube } from "react-icons/fa";
import { FaXTwitter } from "react-icons/fa6";
import { LuArrowRight, LuCalendarDays, LuChevronDown, LuMail, LuMapPin } from "react-icons/lu";
import { useHeaderUser } from "@/components/layout/HeaderAuth";
import { EVENT } from "@/lib/event";
import { FOOTER_GROUPS } from "@/lib/navigation";
import { MEMBER_HOME } from "@/lib/navigation/memberNav";

const SOCIALS = [
  { label: "Instagram", href: "https://www.instagram.com/rajgirmarathon", Icon: FaInstagram },
  { label: "Facebook", href: "https://facebook.com", Icon: FaFacebookF },
  { label: "X (Twitter)", href: "https://twitter.com", Icon: FaXTwitter },
  { label: "YouTube", href: "https://youtube.com", Icon: FaYoutube },
];

const LINK = "text-[14px] leading-6 text-white/70 transition-colors hover:text-white focus-visible:text-white";

/**
 * The footer of every real-site page: an optional call-to-action band (not on the homepage, which ends with its own),
 * the brand with contact and social links next to the five site-map groups (accordions on phones), and a bottom bar.
 * Colours are explicit so it looks the same inside and outside the homepage's `.rd` scope. Links come from
 * lib/navigation/publicNav (FOOTER_GROUPS).
 */
export default function SiteFooter() {
  const pathname = usePathname();
  const user = useHeaderUser();
  const [open, setOpen] = useState<string | null>(null);
  const year = new Date().getFullYear();
  const showCta = pathname !== "/" && !user;
  const logoHref = user ? MEMBER_HOME : "/";

  return (
    <footer className="w-full bg-[#111111] text-white print:hidden">
      {showCta ? (
        <div className="border-b border-white/10">
          <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-5 px-6 py-10 md:flex-row md:items-center">
            <div>
              <h2 className="text-[24px] font-semibold leading-8 tracking-tight text-white sm:text-[28px] sm:leading-9">Ready to run through 2,500 years of history?</h2>
              <p className="mt-1 text-[15px] leading-6 text-white/65">Register as a runner, or find your role as a partner, volunteer or visitor.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/how-it-works/runner" className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#E31B23] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-[#C8141C]">
                Register now <LuArrowRight aria-hidden />
              </Link>
              <Link href="/how-it-works" className="inline-flex h-11 items-center rounded-lg border border-white/30 px-5 text-[15px] font-semibold text-white transition-colors hover:bg-white/10">
                How it works
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      <div className="mx-auto max-w-[1280px] px-6 py-12 lg:py-14">
        <div className="grid gap-10 lg:grid-cols-12">
          {/* Brand, contact, socials */}
          <div className="lg:col-span-4">
            <Link href={logoHref} aria-label="Rajgir Marathon home" className="inline-flex">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/rajgir_new_logo.png" alt="Rajgir Marathon" className="h-20 w-auto object-contain sm:h-24" />
            </Link>
            <p className="mt-4 max-w-sm text-[14px] leading-6 text-white/65">India&rsquo;s heritage marathon through the ancient capital of Magadha. Run the hills, valleys and sacred monuments of Rajgir, Bihar.</p>

            <ul className="mt-5 space-y-2.5 text-[14px] text-white/80">
              <li className="flex items-start gap-2.5">
                <LuCalendarDays className="mt-0.5 h-[18px] w-[18px] shrink-0 text-white/50" aria-hidden />
                <span>21 Nov 2027</span>
              </li>
              <li className="flex items-start gap-2.5">
                <LuMapPin className="mt-0.5 h-[18px] w-[18px] shrink-0 text-white/50" aria-hidden />
                <span>{EVENT.city}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <LuMail className="mt-0.5 h-[18px] w-[18px] shrink-0 text-white/50" aria-hidden />
                <a href={`mailto:${EVENT.contacts.helpEmail}`} className="break-all transition-colors hover:text-white">
                  {EVENT.contacts.helpEmail}
                </a>
              </li>
            </ul>

            <div className="mt-5 flex items-center gap-2.5">
              {SOCIALS.map(({ label, href, Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={label}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 text-[15px] text-white/80 transition-colors hover:border-[#E31B23] hover:bg-[#E31B23] hover:text-white"
                >
                  <Icon />
                </a>
              ))}
            </div>
          </div>

          {/* Site map */}
          <nav aria-label="Footer" className="lg:col-span-8">
            {/* Desktop and tablet: open columns */}
            <div className="hidden grid-cols-3 gap-x-8 gap-y-10 md:grid xl:grid-cols-5">
              {FOOTER_GROUPS.map((group) => (
                <div key={group.title}>
                  <h3 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-white/50">{group.title}</h3>
                  <ul className="mt-3 space-y-1.5">
                    {group.links.map((l) => (
                      <li key={l.href + l.title}>
                        <Link href={l.href} className={LINK}>
                          {l.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            {/* Phone: accordions keep the footer short */}
            <div className="divide-y divide-white/10 border-y border-white/10 md:hidden">
              {FOOTER_GROUPS.map((group) => {
                const isOpen = open === group.title;
                return (
                  <div key={group.title}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpen(isOpen ? null : group.title)}
                      className="flex min-h-12 w-full items-center justify-between gap-3 py-3 text-left text-[15px] font-semibold text-white"
                    >
                      {group.title}
                      <LuChevronDown className={`h-4 w-4 text-white/60 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                    </button>
                    {isOpen ? (
                      <ul className="pb-3">
                        {group.links.map((l) => (
                          <li key={l.href + l.title}>
                            <Link href={l.href} className={`${LINK} flex min-h-10 items-center`}>
                              {l.title}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </nav>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-3 px-6 py-5 text-[13px] text-white/55 sm:flex-row sm:items-center">
          <p>&copy; {year} Rajgir Marathon Digital Platform. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <Link href="/contact" className="transition-colors hover:text-white">Support</Link>
            <Link href="/support/faq" className="transition-colors hover:text-white">FAQ</Link>
            <Link href="/how-it-works" className="transition-colors hover:text-white">How it works</Link>
            <span>Mobile app: coming soon</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
