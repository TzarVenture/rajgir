"use client";

import Link from "next/link";
import { LuCalendar, LuCrown, LuLock, LuMapPin, LuMegaphone, LuShieldCheck, LuTarget, LuUserPlus, LuUsers } from "react-icons/lu";
import { Alert, Avatar, Chip, SeatBar, formatDate, primary, roleLabel, secondary } from "@/components/community/ui";
import { GroundCard } from "@/components/community/Grounds";
import type { ApiCommunityDetail } from "@/lib/api";

/**
 * Pieces shared by the two community screens:
 *  - the member-facing profile at /community/[id] (like a group's "Group info": about, members, join, chat);
 *  - the management screen in the user panel at /dashboard/communities/[id] (members, requests, settings).
 */

/** Highest member limit an owner can ask for (the server enforces the same). */
export const MAX_LIMIT = 1000;

export const accountRole = (role: string | null) => (role ? role.replace(/_/g, " ").toLowerCase() : "member");
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Where a manager runs a community, and where everyone else sees it. */
export const manageHref = (id: string, tab?: string) => `/dashboard/communities/${id}${tab ? `?tab=${tab}` : ""}`;
export const profileHref = (id: string) => `/community/${id}`;

/** Name, organisation, status chips and key numbers, with the screen's own actions on the right. */
export function CommunityHeader({ community: c, actions, notice }: { community: ApiCommunityDetail; actions: React.ReactNode; notice?: React.ReactNode }) {
  const isMember = c.myRole !== null;
  return (
    <>
      {c.frozen ? (
        <Alert tone="bad">
          Frozen by the organisers{c.frozenReason ? `: ${c.frozenReason}` : ""}. The group chat is read-only and no one new can join.
        </Alert>
      ) : null}
      {notice}
      <header className="rounded-xl border border-[var(--rd-line)] bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <Avatar name={c.name} size="lg" />
            <div className="min-w-0">
              <h1 className="break-words text-[20px] font-semibold leading-7 tracking-[-0.01em] sm:text-[24px] sm:leading-8">{c.name}</h1>
              <p className="mt-0.5 break-words text-[14px] text-[var(--rd-text)]">{c.clubName}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {c.visibility === "PRIVATE" ? (
                  <Chip tone="ink">
                    <LuLock className="h-3 w-3" aria-hidden /> Private
                  </Chip>
                ) : (
                  <Chip tone="ink">Public</Chip>
                )}
                {c.adminsOnlyPost ? (
                  <Chip tone="ink">
                    <LuMegaphone className="h-3 w-3" aria-hidden /> Only admins send
                  </Chip>
                ) : null}
                {c.frozen ? <Chip tone="bad">Frozen</Chip> : c.isFull ? <Chip tone="warn">Full</Chip> : null}
                {isMember ? (
                  <Chip tone="accent">
                    {c.myRole === "OWNER" ? <LuCrown className="h-3 w-3" aria-hidden /> : c.myRole === "ADMIN" ? <LuShieldCheck className="h-3 w-3" aria-hidden /> : null}
                    You: {roleLabel(c.myRole)}
                  </Chip>
                ) : null}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:flex lg:shrink-0 lg:flex-wrap lg:justify-end">{actions}</div>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-[var(--rd-line)] pt-4 text-[13px] sm:grid-cols-4">
          <Stat icon={<LuUsers className="h-4 w-4" aria-hidden />} label="Members" value={`${c.memberCount} / ${c.maxMembers}`} />
          <Stat icon={<LuMapPin className="h-4 w-4" aria-hidden />} label="City" value={c.city} />
          <Stat icon={<LuShieldCheck className="h-4 w-4" aria-hidden />} label="Admins" value={c.adminCount === 0 ? "Owner only" : plural(c.adminCount, "admin")} />
          <Stat icon={<LuCalendar className="h-4 w-4" aria-hidden />} label="Created" value={formatDate(c.createdAt)} />
        </dl>
      </header>
    </>
  );
}

/** Section tabs as links, so each has its own URL. Scrolls sideways on narrow phones. */
export function CommunityTabs<T extends string>({ label, tabs, active, href }: { label: string; tabs: Array<{ id: T; label: string; badge?: number; urgent?: boolean }>; active: T; href: (id: T) => string }) {
  if (tabs.length < 2) return null;
  return (
    <nav aria-label={label} className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max border-b border-[var(--rd-line)] sm:gap-1">
        {tabs.map((t) => {
          const on = t.id === active;
          return (
            <li key={t.id}>
              <Link
                href={href(t.id)}
                scroll={false}
                aria-current={on ? "page" : undefined}
                className={`-mb-px inline-flex h-11 items-center gap-2 border-b-2 px-2 text-[13px] font-medium transition sm:px-4 sm:text-[14px] ${on ? "border-[var(--rd-accent)] text-[var(--rd-ink)]" : "border-transparent text-[var(--rd-mute)] hover:text-[var(--rd-ink)]"}`}
              >
                {t.label}
                {t.badge ? (
                  <span className={`rounded-full px-1.5 text-[12px] leading-5 ${t.urgent ? "bg-[var(--rd-accent)] text-white" : "hidden bg-[var(--rd-soft)] text-[var(--rd-text)] sm:inline"}`}>{t.badge}</span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-[12px] text-[var(--rd-mute)]">
        {icon}
        {label}
      </dt>
      <dd className="mt-0.5 truncate font-medium text-[var(--rd-ink)]">{value}</dd>
    </div>
  );
}

export function JoinAction({ community: c, onRequest }: { community: ApiCommunityDetail; onRequest: () => void }) {
  if (c.myStatus === "PENDING")
    return (
      <span className={`${secondary} pointer-events-none`} aria-live="polite">
        Request sent
      </span>
    );
  if (c.frozen || c.isFull)
    return (
      <span className={`${secondary} pointer-events-none opacity-60`}>
        {c.frozen ? "Not taking members" : "Community full"}
      </span>
    );
  return (
    <button type="button" onClick={onRequest} className={primary}>
      <LuUserPlus className="h-4 w-4" aria-hidden /> {c.myStatus === "REJECTED" ? "Ask again" : "Request to join"}
    </button>
  );
}

// ---------- About ----------

export function AboutPanel({ community: c }: { community: ApiCommunityDetail }) {
  const manager = c.myRole === "OWNER" || c.myRole === "ADMIN";
  const rows: Array<{ icon: React.ReactNode; label: string; value: string }> = [
    { icon: <LuCrown className="h-4 w-4" aria-hidden />, label: "Owner", value: c.ownerName || c.clubName },
    { icon: <LuMapPin className="h-4 w-4" aria-hidden />, label: "City", value: c.city },
    ...(c.ground ? [{ icon: <LuMapPin className="h-4 w-4" aria-hidden />, label: "Ground", value: c.ground.name }] : []),
    ...(c.focus ? [{ icon: <LuTarget className="h-4 w-4" aria-hidden />, label: "Focus", value: c.focus }] : []),
    {
      icon: <LuLock className="h-4 w-4" aria-hidden />,
      label: "Who can join",
      value: c.visibility === "PUBLIC" ? "Anyone signed in can ask; requests are approved" : "Private: the organization adds its own runners",
    },
    { icon: <LuMegaphone className="h-4 w-4" aria-hidden />, label: "Who can send messages", value: c.adminsOnlyPost ? "Only the owner and admins" : "All members" },
    { icon: <LuUsers className="h-4 w-4" aria-hidden />, label: "Member limit", value: `${c.maxMembers} (${c.memberCount} in)` },
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6">
      <div className="min-w-0 space-y-4 lg:space-y-6">
        <section className="rounded-xl border border-[var(--rd-line)] bg-white p-4 sm:p-6">
          <h2 className="text-[15px] font-semibold">Description</h2>
          <p className="mt-2 whitespace-pre-wrap break-words text-[14px] leading-6 text-[var(--rd-text)]">{c.description}</p>
        </section>
        <section aria-labelledby="where-we-run" className="rounded-xl border border-[var(--rd-line)] bg-white p-4 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="where-we-run" className="text-[15px] font-semibold">Where we run</h2>
            {manager ? (
              <Link href={`${manageHref(c.id, "settings")}#ground`} className="text-[13px] font-medium text-[var(--rd-accent)] hover:underline">
                {c.ground ? "Edit ground" : "Add the ground"}
              </Link>
            ) : null}
          </div>
          <div className="mt-3">
            {c.ground ? (
              <GroundCard ground={c.ground} />
            ) : (
              <p className="text-[13px] text-[var(--rd-mute)]">{manager ? "You have not added where the group runs yet." : "The organisers have not added where the group runs yet."}</p>
            )}
          </div>
        </section>
      </div>
      <section className="rounded-xl border border-[var(--rd-line)] bg-white p-4 sm:p-6">
        <h2 className="text-[15px] font-semibold">Details</h2>
        <dl className="mt-3 space-y-3">
          {rows.map((r) => (
            <div key={r.label} className="flex gap-3 text-[13px]">
              <dt className="mt-0.5 shrink-0 text-[var(--rd-mute)]" aria-label={r.label}>
                {r.icon}
              </dt>
              <dd className="min-w-0">
                <span className="block text-[12px] text-[var(--rd-mute)]">{r.label}</span>
                <span className="block break-words text-[var(--rd-ink)]">{r.value}</span>
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-4">
          <SeatBar used={c.memberCount} max={c.maxMembers} />
        </div>
      </section>
    </div>
  );
}
