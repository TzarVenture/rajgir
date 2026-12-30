import type { Metadata } from "next";
import Link from "next/link";
import FeedView from "@/components/feed/FeedView";
import SiteFooter from "@/components/layout/SiteFooter";
import SiteHeader from "@/components/layout/SiteHeader";
import { Avatar } from "@/components/profile/Avatar";
import { Notice } from "@/components/ui";
import StatusStrip from "@/components/status/StatusStrip";
import { api, type ApiFeedFilter } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";
import { roleLabel } from "@/lib/auth/roles";
import { FEED_ERRORS, feedError } from "@/lib/feed/errors";

export const metadata: Metadata = {
  title: "Feed | Rajgir Marathon",
  description: "Training, tips and race day stories from Rajgir Marathon influencers.",
};

/** Member feed: influencers publish, every signed-in member likes, comments, saves and shares. ?tab=saved|mine */
export default async function FeedPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser("/feed");
  const ctx = await authContext();
  const { tab } = await searchParams;
  const isInfluencer = user.role === "INFLUENCER";
  const filter: ApiFeedFilter | undefined = tab === "saved" ? "saved" : tab === "mine" && isInfluencer ? "mine" : undefined;

  const isRunner = user.role === "RUNNER";
  // The strip is an extra: when it cannot be loaded the feed is shown without it.
  const [feed, statuses, influencer] = ctx
    ? await Promise.all([api.feed.list({ filter }, ctx), isRunner ? api.statuses.list(ctx) : null, isInfluencer ? api.influencers.me(ctx) : null])
    : [null, null, null];
  // Posting opens when the organisers approve the influencer (the API enforces it).
  const canPost = influencer?.data?.status === "approved";
  const error = feed?.success ? null : feedError(feed ?? {}, FEED_ERRORS.feed);

  const tabs = [
    { href: "/feed", label: "All posts", active: !filter },
    { href: "/feed?tab=saved", label: "Saved", active: filter === "saved" },
    ...(isInfluencer ? [{ href: "/feed?tab=mine", label: "My posts", active: filter === "mine" }] : []),
  ];

  return (
    <div className="rd flex min-h-screen w-full flex-col bg-white text-[var(--rd-ink)]">
      <SiteHeader />
      <main className="flex-1 bg-[var(--rd-soft)]">
        <div className="mx-auto w-full max-w-[912px] px-4 pb-16 pt-5 sm:px-6 sm:pt-8">
          <h1 className="mb-4 text-[22px] font-semibold leading-8 tracking-[-0.02em] sm:text-[26px]">Feed</h1>
          <div className="grid items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6">
            <aside className="space-y-3 lg:sticky lg:top-[91px]">
              <div className="hidden rounded-xl border border-[var(--rd-line)] bg-white p-4 text-center lg:block">
                <Avatar name={user.name} src={user.avatarUrl} size="lg" />
                <p className="mt-2 truncate text-[15px] font-semibold">{user.name}</p>
                <p className="text-[13px] text-[var(--rd-mute)]">{roleLabel(user.role)}</p>
              </div>
              <nav aria-label="Feed views" className="flex gap-1 rounded-xl border border-[var(--rd-line)] bg-white p-1 lg:flex-col">
                {tabs.map((t) => (
                  <Link
                    key={t.href}
                    href={t.href}
                    aria-current={t.active ? "page" : undefined}
                    className={`flex h-10 flex-1 items-center justify-center whitespace-nowrap rounded-lg px-3 text-[14px] font-medium lg:flex-none lg:justify-start ${t.active ? "bg-[var(--rd-accent-soft)] text-[var(--rd-accent-dark)]" : "text-[var(--rd-text)] hover:bg-[var(--rd-soft)]"}`}
                  >
                    {t.label}
                  </Link>
                ))}
              </nav>
            </aside>

            <div className="mx-auto w-full max-w-[600px]">
              {statuses?.success && statuses.data ? <StatusStrip me={{ name: user.name, avatarUrl: user.avatarUrl }} initial={statuses.data} /> : null}
              {influencer?.data && !canPost ? (
                <Notice tone="info" className="mb-4">
                  You can post here once the organisers approve your influencer profile.{" "}
                  <Link href="/dashboard/influencer" className="font-semibold underline">
                    See your status
                  </Link>
                </Notice>
              ) : null}
              {/* A new tab starts a new list. */}
              <FeedView
                key={filter ?? "all"}
                me={{ name: user.name, avatarUrl: user.avatarUrl }}
                canPost={canPost}
                filter={filter}
                initialPosts={feed?.data?.posts ?? []}
                initialCursor={feed?.data?.nextCursor ?? null}
                error={error}
              />
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
