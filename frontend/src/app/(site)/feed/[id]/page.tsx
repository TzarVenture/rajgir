import type { Metadata } from "next";
import Link from "next/link";
import SinglePost from "@/components/feed/SinglePost";
import SiteFooter from "@/components/layout/SiteFooter";
import SiteHeader from "@/components/layout/SiteHeader";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";
import { FEED_ERRORS, feedError } from "@/lib/feed/errors";

export const metadata: Metadata = { title: "Post | Rajgir Marathon" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function FeedPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const valid = UUID.test(id);
  const user = await requireUser(valid ? `/feed/${id}` : "/feed");
  const ctx = await authContext();
  const res = valid && ctx ? await api.feed.post(id, ctx) : null;

  return (
    <div className="rd flex min-h-screen w-full flex-col bg-white text-[var(--rd-ink)]">
      <SiteHeader />
      <main className="flex-1 bg-[var(--rd-soft)]">
        <div className="mx-auto w-full max-w-[640px] px-4 pb-16 pt-5 sm:pt-8">
          <Link href="/feed" className="mb-3 inline-block text-[14px] font-medium text-[var(--rd-text)] hover:text-[var(--rd-ink)]">
            ← Feed
          </Link>
          {res?.success && res.data ? (
            <SinglePost initial={res.data} me={{ name: user.name, avatarUrl: user.avatarUrl }} />
          ) : (
            <div className="rounded-xl border border-[var(--rd-line)] bg-white px-4 py-10 text-center text-[15px]">
              {valid ? feedError(res ?? {}, FEED_ERRORS.post) : "This post is no longer available."}
            </div>
          )}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
