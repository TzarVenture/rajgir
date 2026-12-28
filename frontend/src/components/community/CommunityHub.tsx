"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LuArrowRight, LuChevronLeft, LuChevronRight, LuLock, LuMapPin, LuMegaphone, LuMessageCircle, LuSearch, LuUsers, LuX } from "react-icons/lu";
import JoinDialog from "@/components/community/JoinDialog";
import { useCommunityLive } from "@/components/community/useCommunityLive";
import { Alert, Avatar, Chip, field, primary, roleLabel, secondary } from "@/components/community/ui";
import type { ApiCommunity, ApiMyCommunity } from "@/lib/api";

interface Props {
  communities: ApiCommunity[];
  mine: ApiMyCommunity[];
  /** Team captain, school coordinator or corporate manager: they create and run communities from their panel. */
  canCreate: boolean;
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

/**
 * The member-facing community space: the communities I am in (straight into their chat) and Discover with search and pages.
 * Creating and running communities is not done here; it lives in the user panel at /dashboard/communities.
 */
export default function CommunityHub({ communities, mine, canCreate, error, query, page, hasMore }: Props) {
  const router = useRouter();
  const [joining, setJoining] = useState<ApiCommunity | null>(null);
  const [searchText, setSearchText] = useState(query);
  const firstRender = useRef(true);

  useEffect(() => {
    setSearchText(query);
  }, [query]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const trimmed = searchText.trim();
    if (trimmed === query) return;
    const timer = setTimeout(() => {
      router.replace(pageHref(trimmed, 1), { scroll: false });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchText, query, router]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    router.replace(pageHref(searchText.trim(), 1), { scroll: false });
  }

  // New requests, answers, removals and edits arrive live: re-read the page data when one does.
  useCommunityLive(() => router.refresh());

  const mineIds = new Set(mine.map((c) => c.id));
  const discover = communities.filter((c) => !mineIds.has(c.id));
  const managed = mine.filter((c) => c.myRole === "OWNER" || c.myRole === "ADMIN");
  const waiting = managed.reduce((n, c) => n + c.pendingRequests, 0);

  return (
    <div className="space-y-8 sm:space-y-10">
      {error ? <Alert tone="bad">{error}</Alert> : null}

      {canCreate || managed.length > 0 ? (
        <Link
          href="/dashboard/communities"
          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--rd-line)] bg-white px-4 py-3 text-[14px] transition hover:border-[var(--rd-accent)]/40 sm:px-5"
        >
          <span className="min-w-0">
            <span className="block font-medium text-[var(--rd-ink)]">{canCreate ? "Create and manage your communities" : "Manage the communities you run"}</span>
            <span className="block text-[13px] text-[var(--rd-mute)]">
              {waiting > 0 ? `${waiting} join ${waiting === 1 ? "request is" : "requests are"} waiting. ` : ""}Members, requests and settings are in your dashboard.
            </span>
          </span>
          <LuArrowRight className="h-4 w-4 shrink-0 text-[var(--rd-mute)]" aria-hidden />
        </Link>
      ) : null}

      {mine.length > 0 ? (
        <section aria-labelledby="mine-title">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 id="mine-title" className="text-[13px] font-bold uppercase tracking-wider text-[var(--rd-mute)]">
              Your communities ({mine.length})
            </h2>
          </div>
          <ul className="divide-y divide-[var(--rd-line)] overflow-hidden rounded-xl border border-[var(--rd-line)] bg-white shadow-2xs">
            {mine.map((c) => (
              <li key={c.id}>
                <CommunityRow community={c}>
                  {c.channelId ? (
                    <Link href={`/chat?c=${c.channelId}`} className={`${primary} relative z-10`}>
                      <LuMessageCircle className="h-4 w-4" aria-hidden /> Chat
                    </Link>
                  ) : null}
                  {c.myRole === "OWNER" || c.myRole === "ADMIN" ? (
                    <Link href={c.pendingRequests > 0 ? `/dashboard/communities/${c.id}?tab=requests` : `/dashboard/communities/${c.id}`} className={`${secondary} relative z-10`}>
                      Manage
                      {c.pendingRequests > 0 ? <span className="rounded-full bg-[var(--rd-accent)] px-1.5 text-[12px] leading-5 text-white">{c.pendingRequests}</span> : null}
                    </Link>
                  ) : (
                    <Link href={`/community/${c.id}`} className={`${secondary} relative z-10`}>
                      <LuUsers className="h-4 w-4" aria-hidden /> View community
                    </Link>
                  )}
                </CommunityRow>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="discover-title">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="discover-title" className="shrink-0 text-[13px] font-bold uppercase tracking-wider text-[var(--rd-mute)]">
            Discover communities
          </h2>
          {/* Server-side search: live-debounced and also works on Enter / Search button. */}
          <form method="get" action="/community" onSubmit={handleSearchSubmit} role="search" className="flex w-full max-w-md items-center gap-2">
            <label className="relative flex-1">
              <span className="sr-only">Search communities</span>
              <LuSearch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--rd-mute)]" aria-hidden />
              <input
                name="q"
                type="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search by name, organization, city or ground"
                maxLength={60}
                className={`${field} !rounded-full !pl-10 ${searchText ? "!pr-9" : ""}`}
              />
              {searchText ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchText("");
                    router.replace("/community", { scroll: false });
                  }}
                  className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[var(--rd-mute)] hover:bg-[var(--rd-soft)] hover:text-[var(--rd-ink)]"
                >
                  <LuX className="h-3.5 w-3.5" aria-hidden />
                </button>
              ) : null}
            </label>
            <button type="submit" className={`${secondary} !rounded-full`}>
              Search
            </button>
          </form>
        </div>
        {discover.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--rd-line)] bg-white px-4 py-10 text-center text-[14px] text-[var(--rd-mute)]">
            {query ? "No communities match your search." : "No other communities yet. Clubs, schools and companies can start one from their account."}
          </p>
        ) : (
          <ul className="divide-y divide-[var(--rd-line)] overflow-hidden rounded-xl border border-[var(--rd-line)] bg-white shadow-2xs">
            {discover.map((c) => (
              <li key={c.id}>
                <CommunityRow community={c}>
                  <JoinButton community={c} onRequest={() => setJoining(c)} />
                </CommunityRow>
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

/** WhatsApp/Telegram-style community row; the row opens the community page while action buttons act independently. */
function CommunityRow({ community: c, children }: { community: ApiCommunity; children: React.ReactNode }) {
  return (
    <article className="relative flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--rd-soft)]/60 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5 sm:py-4">
      <div className="flex min-w-0 flex-1 items-start gap-3.5 sm:items-center">
        <Avatar name={c.name} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-[15px] font-semibold text-[var(--rd-ink)] sm:text-[16px]">
              <Link href={`/community/${c.id}`} className="after:absolute after:inset-0 focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[var(--rd-accent)]">
                {c.name}
              </Link>
            </h3>
            {c.myRole ? <Chip tone="accent">{roleLabel(c.myRole)}</Chip> : null}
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
          </div>
          <p className="mt-0.5 truncate text-[13px] text-[var(--rd-text)]">
            <span className="font-medium text-[var(--rd-ink)]">{c.clubName}</span>
            {c.description ? <span className="text-[var(--rd-mute)]"> · {c.description}</span> : null}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-0.5 text-[12px] text-[var(--rd-mute)]">
            <span className="inline-flex min-w-0 items-center gap-1" title={c.ground ? `Runs at: ${c.ground.name}` : undefined}>
              <LuMapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="truncate">{c.ground ? `${c.ground.name}, ${c.city}` : c.city}</span>
            </span>
            <span className="inline-flex items-center gap-1" title="Members / member limit">
              <LuUsers className="h-3.5 w-3.5" aria-hidden /> {c.memberCount} / {c.maxMembers} members
            </span>
            {c.focus ? <span className="truncate">{c.focus}</span> : null}
          </p>
        </div>
      </div>
      <div className="relative z-10 flex shrink-0 items-center gap-2 sm:justify-end">{children}</div>
    </article>
  );
}

function JoinButton({ community: c, onRequest }: { community: ApiCommunity; onRequest: () => void }) {
  if (c.myStatus === "PENDING") return <span className={`${secondary} relative z-10 pointer-events-none`}>Request sent</span>;
  if (c.isFull) return <span className={`${secondary} relative z-10 pointer-events-none opacity-60`}>Community full</span>;
  return (
    <button type="button" onClick={onRequest} className={`${primary} relative z-10`}>
      {c.myStatus === "REJECTED" ? "Ask again" : "Request to join"}
    </button>
  );
}
