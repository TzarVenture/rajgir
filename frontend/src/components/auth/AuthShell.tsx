import Link from "next/link";
import { LuArrowLeft, LuCheck } from "react-icons/lu";

const LOGO = "/images/rajgir_new_logo.png";

const POINTS = [
  "One account for every role",
  "Registration, bib and schedule in one place",
  "Race updates by email and SMS",
];

/**
 * Shared page frame for sign-in, sign-up, verification and onboarding screens.
 * "narrow" (login, sign-up, password screens): split screen on large displays, a brand photo beside the form;
 * on phones just a slim logo bar above the form. "wide" (onboarding): a single centred column. "full" (role chooser): 1120px content on a soft background.
 */
export default function AuthShell({
  children,
  width = "narrow",
}: {
  children: React.ReactNode;
  width?: "narrow" | "wide" | "full";
}) {
  const year = new Date().getFullYear();
  const full = width === "full";
  const wide = width === "wide" || full;

  return (
    <div className={`rd flex min-h-screen ${full ? "bg-[#F7F7F8]" : "bg-white"} text-[#111111] selection:bg-[#E31B23] selection:text-white`}>
      {!wide ? (
        <aside className="relative hidden w-[44%] max-w-[720px] shrink-0 overflow-hidden bg-[#111111] lg:block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/home/hero-scene.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/45 to-black/85" />
          <div className="relative flex h-full flex-col justify-center p-10 xl:p-14">
            <div>
              <h2 className="max-w-md text-[36px] font-semibold leading-[1.1] tracking-tight text-white xl:text-[44px]">Where every step tells a story.</h2>
              <ul className="mt-6 space-y-3">
                {POINTS.map((p) => (
                  <li key={p} className="flex items-start gap-3 text-[15px] leading-6 text-white">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E31B23] text-white">
                      <LuCheck className="h-3 w-3" aria-hidden />
                    </span>
                    {p}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </aside>
      ) : null}

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between px-5 py-3 sm:px-8 sm:py-4">
          {wide ? (
            <Link href="/" aria-label="Rajgir Marathon home" className="inline-flex">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={LOGO} alt="Rajgir Marathon" className="h-10 w-auto object-contain sm:h-12" />
            </Link>
          ) : (
            <span />
          )}
          <Link href="/" className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[#6B7280] transition-colors hover:text-[#E31B23]">
            <LuArrowLeft className="h-4 w-4" aria-hidden />
            Back to home
          </Link>
        </header>

        <div className="flex flex-1 items-start justify-center px-5 pb-6 pt-0 sm:px-8">
          <div className={`w-full ${full ? "max-w-[1120px]" : wide ? "max-w-3xl" : "max-w-[400px]"}`}>
            {wide ? null : (
              <Link href="/" aria-label="Rajgir Marathon home" className="mb-6 flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={LOGO} alt="Rajgir Marathon" className="h-16 w-auto object-contain sm:h-20" />
              </Link>
            )}
            {children}
          </div>
        </div>

        <p className="px-5 pb-4 text-center text-[13px] text-[#9CA3AF] sm:px-8">&copy; {year} Rajgir Marathon Digital Platform. All rights reserved.</p>
      </main>
    </div>
  );
}
