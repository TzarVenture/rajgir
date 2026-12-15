import Link from "next/link";
import type { ReactNode } from "react";
import { LuArrowRight } from "react-icons/lu";
import SiteFooter from "@/components/layout/SiteFooter";
import SiteHeader from "@/components/layout/SiteHeader";
import { Breadcrumb, type Crumb } from "@/components/ui";

/** Shell for the /media and /results pages: header, breadcrumb, title, content, footer. */
export function PublicPage({
  crumbs,
  title,
  description,
  action,
  wide = false,
  children,
}: {
  crumbs: Crumb[];
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen w-full flex-col bg-white font-manrope text-charcoal-900">
      <SiteHeader />
      <main className="flex-1 bg-surface-soft px-4 py-10 sm:px-6 lg:px-8">
        <div className={`mx-auto w-full space-y-8 ${wide ? "max-w-7xl" : "max-w-5xl"}`}>
          <div className="border-b border-charcoal-200 pb-6">
            <Breadcrumb items={crumbs} />
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <h1 className="font-barlow text-3xl font-bold uppercase tracking-tight text-charcoal-900 sm:text-4xl">{title}</h1>
                {description ? <div className="mt-1.5 max-w-3xl text-sm text-charcoal-600">{description}</div> : null}
              </div>
              {action}
            </div>
          </div>
          {children}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

/** Heading for a block on a hub page, with an optional "see all" link. */
export function SectionHeading({ title, href, linkLabel = "See all" }: { title: string; href?: string; linkLabel?: string }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <h2 className="font-barlow text-xl font-bold uppercase tracking-tight text-charcoal-900 sm:text-2xl">{title}</h2>
      {href ? (
        <Link href={href} className="group inline-flex shrink-0 items-center gap-1 text-xs font-bold uppercase tracking-wider text-brand-red">
          {linkLabel}
          <LuArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}

/** Shown when nothing has been published yet (or the API could not be reached). */
export function EmptyNote({ children }: { children: ReactNode }) {
  return <div className="rounded-card border border-dashed border-charcoal-300 bg-white px-6 py-12 text-center text-sm text-charcoal-600">{children}</div>;
}

/** Previous / next links for paged lists. */
export function Pager({ page, total, pageSize, href }: { page: number; total: number; pageSize: number; href: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between text-sm">
      {page > 1 ? (
        <Link className="font-semibold text-brand-red hover:underline" href={href(page - 1)} rel="prev">
          Previous
        </Link>
      ) : (
        <span />
      )}
      <span className="text-charcoal-500">
        Page {page} of {pages}
      </span>
      {page < pages ? (
        <Link className="font-semibold text-brand-red hover:underline" href={href(page + 1)} rel="next">
          Next
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

/** ?page= as a whole number from 1 to 1000. */
export function pageParam(value: string | string[] | undefined): number {
  const n = Number.parseInt(Array.isArray(value) ? (value[0] ?? "") : (value ?? ""), 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), 1000) : 1;
}
