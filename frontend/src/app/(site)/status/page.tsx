import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LuArrowLeft } from "react-icons/lu";
import SiteFooter from "@/components/layout/SiteFooter";
import SiteHeader from "@/components/layout/SiteHeader";
import StatusHub from "@/components/status/StatusHub";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";
import { feedError } from "@/lib/feed/errors";

export const metadata: Metadata = {
  title: "Status | Rajgir Marathon",
  description: "Share a status for 24 hours and see what your connections are up to.",
};

/** 24-hour statuses, opened from the signed-in homepage. Runner accounts only. */
export default async function StatusPage() {
  const user = await requireUser("/status");
  if (user.role !== "RUNNER") redirect("/feed");
  const ctx = await authContext();
  const res = ctx ? await api.statuses.list(ctx) : null;

  return (
    <div className="rd flex min-h-screen w-full flex-col bg-white text-[var(--rd-ink)]">
      <SiteHeader />
      <main className="flex-1 bg-[var(--rd-soft)]">
        <div className="mx-auto w-full max-w-[648px] px-4 pb-16 pt-5 sm:px-6 sm:pt-8">
          <Link href="/feed" className="inline-flex h-8 items-center gap-1.5 text-[13px] font-medium text-[var(--rd-text)] hover:text-[var(--rd-ink)]">
            <LuArrowLeft className="h-4 w-4" aria-hidden /> Back to the feed
          </Link>
          <h1 className="mb-4 text-[22px] font-semibold leading-8 tracking-[-0.02em] sm:text-[26px]">Status</h1>
          <StatusHub
            me={{ name: user.name, avatarUrl: user.avatarUrl }}
            initial={res?.data ?? { mine: [], people: [] }}
            error={res?.success ? null : feedError(res ?? {}, "We couldn't load the statuses right now. Please try again in a moment.")}
          />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
