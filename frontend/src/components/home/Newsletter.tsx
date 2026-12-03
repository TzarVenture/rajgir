"use client";

import Link from "next/link";
import { useState } from "react";
import { LuArrowRight } from "react-icons/lu";
import { Reveal } from "./Reveal";
import { SiteIcon } from "./art/SiteIcons";

/**
 * Closing call to action with the newsletter sign-up beside it. The form only records the "subscribed" state in the
 * browser for now (no backend endpoint exists yet); wire `onSubmit` to the API when it does.
 */
export function Newsletter() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);

  return (
    <section className="rd-section" aria-labelledby="newsletter-heading">
      <div className="rd-wrap">
        <Reveal>
          <div className="relative overflow-hidden rounded-[20px] bg-[var(--rd-ink)] p-6 text-white sm:p-10">
            <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full" style={{ background: "radial-gradient(closest-side, rgba(227,27,35,0.35), transparent)" }} aria-hidden />
            <div className="relative grid gap-8 lg:grid-cols-[1.2fr_1fr] lg:items-center">
              <div>
                <h2 id="newsletter-heading" className="text-[30px] font-semibold leading-9 tracking-tight text-white">
                  Ready to run through 2,500 years of history?
                </h2>
                <p className="mt-2 max-w-md text-[15px] leading-6 text-white/75">Register now, or join as a volunteer, club, company or partner.</p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <Link href="/how-it-works/runner" className="rd-btn rd-btn-primary">
                    Register now <LuArrowRight aria-hidden />
                  </Link>
                  <Link href="#roles" className="rd-btn !border-white/40 !bg-transparent !text-white hover:!bg-white/10">
                    Join as a partner
                  </Link>
                </div>
              </div>

              <div className="rounded-[14px] border border-white/15 bg-white/5 p-5">
                <p className="text-[15px] font-semibold text-white">Get race updates</p>
                <p className="mt-0.5 text-[13px] text-white/65">Early bird alerts, course maps and expo news.</p>
                {done ? (
                  <div className="rj-pop mt-4 flex items-center gap-2 rounded-[10px] bg-emerald-50 px-4 py-3 text-[14px] font-medium text-emerald-800">
                    <SiteIcon name="check" className="h-5 w-5 text-emerald-600" />
                    Thank you! You are on the list.
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (email.trim()) setDone(true);
                    }}
                    className="mt-4 flex flex-col gap-2 sm:flex-row"
                  >
                    <label htmlFor="newsletter-email" className="sr-only">
                      Email address
                    </label>
                    <input
                      id="newsletter-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Your email address"
                      className="h-10 w-full rounded-[8px] border border-white/20 bg-white px-3.5 text-[14px] text-[var(--rd-ink)] outline-none placeholder:text-[var(--rd-mute)] focus:ring-2 focus:ring-[var(--rd-accent)] sm:flex-1"
                    />
                    <button type="submit" className="rd-btn rd-btn-primary w-full sm:w-auto">
                      Subscribe
                    </button>
                  </form>
                )}
                <p className="mt-2 text-[12px] text-white/50">No spam. Unsubscribe at any time.</p>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
