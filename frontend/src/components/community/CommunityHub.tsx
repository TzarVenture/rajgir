"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LuChevronLeft, LuChevronRight, LuLock, LuMapPin, LuMegaphone, LuMessageCircle, LuPlus, LuSearch, LuUsers } from "react-icons/lu";
import JoinDialog from "@/components/community/JoinDialog";
import { useCommunityLive } from "@/components/community/useCommunityLive";
import { Alert, Avatar, Chip, field, primary, roleLabel, secondary } from "@/components/community/ui";
import type { ApiCommunity, ApiCommunityQuota, ApiMyCommunity } from "@/lib/api";

interface Props {
  communities: ApiCommunity[];
  mine: ApiMyCommunity[];
  /** Team captain, school coordinator or corporate manager. */
  canCreate: boolean;
  /** Organisers: how many communities they run out of their limit. */
  quota: ApiCommunityQuota | null;
  error: string | null;
  /** Current search (server-side, from ?q=). */
  query: string;
  page: number;
  hasMore: boolean;
}

function pageHref(query: string, page: number) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return `/community${qs ? `?${qs}` : ""}`;
}

/** Communities list: mine first, a create prompt for organisations without one, then Discover with search and pages. */
export default function CommunityHub({ communities, mine, canCreate, quota, error, query, page, hasMore }: Props) {
  const router = useRouter();
  const [joining, setJoining] = useState<ApiCommunity | null>(null);

  // New requests, answers, removals and edits arrive live: re-read the page data when one does.
  useCommunityLive(() => router.refresh());

  const mineIds = new Set(mine.map((c) => c.id));
  const discover = communities.filter((c) => !mineIds.has(c.id));
  const owned = mine.filter((c) => c.myRole === "OWNER").length;
  const atLimit = quota ? quota.remaining === 0 : false;

  return (
    <div className="space-y-8 sm:space-y-10">
      {error ? <Alert tone="bad">{error}</Alert> : null}

      {canCreate ? (
        <section className="flex flex-col gap-4 rounded-xl border border-[var(--rd-line)] bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="text-[16px] font-semibold">{owned === 0 ? "Start your community" : "Create another community"}</h2>
            <p className="mt-0.5 max-w-xl text-[13px] text-[var(--rd-text)]">
              {quota
                ? atLimit
                  ? `You run ${quota.used} of ${quota.max} communities. Delete one, or ask the organisers to let you run more.`
                  : `You run ${quota.used} of ${quota.max} communities. Pick runners from your roster; each community holds 100 members to start.`
                : "Bring your registered runners together with a member list, join requests and a group chat."}
            </p>
          </div>
          <Link href="/community/new" className={`${atLimit ? secondary : primary} w-full sm:w-auto`}>
            {atLimit ? (
              "Ask for more communities"
            ) : (
              <>
                <LuPlus className="h-4 w-4" aria-hidden /> Create community
              </>
            )}
          </Link>
        </section>
      ) : null}

      {mine.length > 0 ? (
        <section aria-labelledby="mine-title">
          <h2 id="mine-title" className="mb-3 text-[16px] font-semibold">
            Your communities
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {mine.map((c) => (
              <li key={c.id}>
                <CommunityCard community={c}>
                  {c.channelId ? (
                    <Link href={`/chat?c=${c.channelId}`} className={`${primary} relative z-10 flex-1`}>
                      <LuMessageCircle className="h-4 w-4" aria-hidden /> Chat
                    </Link>
                  ) : null}
                  {c.myRole === "OWNER" || c.myRole === "ADMIN" ? (
                    <Link href={c.pendingRequests > 0 ? `/community/${c.id}?tab=requests` : `/community/${c.id}`} className={`${secondary} relative z-10 flex-1`}>
                      Manage
                      {c.pendingRequests > 0 ? <span className="rounded-full bg-[var(--rd-accent)] px-1.5 text-[12px] leading-5 text-white">{c.pendingRequests}</span> : null}
                    </Link>
                  ) : null}
                </CommunityCard>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="discover-title">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="discover-title" className="text-[16px] font-semibold">
            Discover communities
          </h2>
          {/* Server-side search: every public community is searchable, not only the page in view. */}
          <form method="get" action="/community" role="search" className="w-full sm:w-80">
            <label className="relative block">
              <span className="sr-only">Search communities</span>
              <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--rd-mute)]" aria-hidden />
              <input name="q" type="search" defaultValue={query} placeholder="Search by name, organization or city" maxLength={60} className={`${field} pl-9`} />
            </label>
          </form>
        </div>
        {discover.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--rd-line)] bg-white px-4 py-10 text-center text-[14px] text-[var(--rd-mute)]">
            {query ? "No communities match your search." : "No other communities yet. Clubs, schools and companies can start one from their account."}
          </p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {discover.map((c) => (
              <li key={c.id}>
                <CommunityCard community={c}>
                  <JoinButton community={c} onRequest={() => setJoining(c)} />
                </CommunityCard>
              </li>
            ))}
          </ul>
        )}
        {page > 1 || hasMore ? (
          <nav aria-label="Community pages" className="mt-5 flex items-center justify-between gap-3 text-[14px]">
            {page > 1 ? (
              <Link href={pageHref(query, page - 1)} className={secondary}>
                <LuChevronLeft className="h-4 w-4" aria-hidden /> Previous
              </Link>
            ) : (
              <span />
            )}
            <span className="text-[var(--rd-mute)]">Page {page}</span>
            {hasMore ? (
              <Link href={pageHref(query, page + 1)} className={secondary}>
                Next <LuChevronRight className="h-4 w-4" aria-hidden />
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </section>

      {joining ? <JoinDialog community={joining} onClose={() => setJoining(null)} /> : null}
    </div>
  );
}

/** One community as a card; the whole card opens its page, the buttons in the footer act on their own. */
function CommunityCard({ community: c, children }: { community: ApiCommunity; children: React.ReactNode }) {
  return (
    <article className="relative flex h-full flex-col rounded-xl border border-[var(--rd-line)] bg-white p-4 transition hover:border-[var(--rd-accent)]/40 hover:shadow-sm sm:p-5">
      <div className="flex items-start gap-3">
        <Avatar id={c.id} name={c.name} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[16px] font-semibold">
            <Link href={`/community/${c.id}`} className="after:absolute after:inset-0 after:rounded-xl focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[var(--rd-accent)]">
              {c.name}
            </Link>
          </h3>
          <p className="truncate text-[13px] text-[var(--rd-mute)]">{c.clubName}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5 empty:hidden">
        {c.visibility === "PRIVATE" ? (
          <Chip tone="ink">
            <LuLock className="h-3 w-3" aria-hidden /> Private
          </Chip>
        ) : null}
        {c.adminsOnlyPost ? (
          <Chip tone="ink">
            <LuMegaphone className="h-3 w-3" aria-hidden /> Announcements
          </Chip>
        ) : null}
        {c.frozen ? <Chip tone="bad">Frozen</Chip> : c.isFull ? <Chip tone="warn">Full</Chip> : null}
        {c.myRole ? <Chip tone="accent">{roleLabel(c.myRole)}</Chip> : null}
      </div>
      <p className="mt-3 line-clamp-2 text-[14px] leading-6 text-[var(--rd-text)]">{c.description}</p>
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--rd-mute)]">
        <span className="inline-flex items-center gap-1">
          <LuMapPin className="h-3.5 w-3.5" aria-hidden /> {c.city}
        </span>
        <span className="inline-flex items-center gap-1" title="Members / member limit">
          <LuUsers className="h-3.5 w-3.5" aria-hidden /> {c.memberCount} / {c.maxMembers}
        </span>
        {c.focus ? <span className="truncate">{c.focus}</span> : null}
      </p>
      <div className="mt-auto flex gap-2 pt-4">{children}</div>
    </article>
  );
}

function JoinButton({ community: c, onRequest }: { community: ApiCommunity; onRequest: () => void }) {
  if (c.myStatus === "PENDING") return <span className={`${secondary} relative z-10 flex-1 pointer-events-none`}>Request sent</span>;
  if (c.isFull) return <span className={`${secondary} relative z-10 flex-1 pointer-events-none opacity-60`}>Community full</span>;
  return (
    <>
      <button type="button" onClick={onRequest} className={`${primary} relative z-10 flex-1`}>
        {c.myStatus === "REJECTED" ? "Ask again" : "Request to join"}
      </button>
    </>
  );
}
