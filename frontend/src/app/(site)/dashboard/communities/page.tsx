import Link from "next/link";
import { LuLock, LuCalendarCheck, LuMapPin, LuMegaphone, LuMessageCircle, LuPlus, LuSettings, LuUsers } from "react-icons/lu";
import { Avatar, Chip } from "@/components/community/ui";
import { Badge, Card, Notice } from "@/components/ui";
import { api, type ApiCommunityRole } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

function roleLabel(role: ApiCommunityRole | null): string {
  return role === "OWNER" ? "Owner" : role === "ADMIN" ? "Admin" : "Member";
}

export const metadata = {
  title: "My Communities | Rajgir Marathon 2027",
};

export default async function DashboardCommunitiesPage() {
  const user = await requireUser("/dashboard/communities");
  const ctx = await authContext();
  const canCreate =
    user.role === "TEAM_CAPTAIN" || user.role === "SCHOOL_COORDINATOR" || user.role === "CORPORATE_MANAGER";

  const [mineRes, quotaRes] = ctx
    ? await Promise.all([api.community.mine(ctx), canCreate ? api.community.quota(ctx) : Promise.resolve(null)])
    : [null, null];

  const communities = mineRes?.success && mineRes.data ? mineRes.data : [];
  const quota = quotaRes?.success ? quotaRes.data : null;
  const atLimit = quota ? quota.remaining === 0 : false;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-charcoal-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">My Communities</h1>
          <p className="mt-1 text-xs text-charcoal-600 sm:text-sm">
            {quota
              ? `You run ${quota.used} of ${quota.max} communities. Click any community to open its group chat.`
              : "Communities you belong to. Click any community to open its group chat."}
          </p>
        </div>
        <div className="flex shrink-0 flex-col gap-2 min-[420px]:flex-row">
          <Link
            href="/community"
            className="inline-flex items-center justify-center gap-2 rounded-btn border border-charcoal-300 bg-white px-4 py-2 text-xs font-semibold text-charcoal-800 transition-colors hover:bg-charcoal-100 sm:text-sm"
          >
            <span>Discover communities</span>
          </Link>
          {canCreate ? (
            <Link
              href="/dashboard/communities/new"
              className="inline-flex items-center justify-center gap-2 rounded-btn bg-brand-red px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-red-dark sm:text-sm"
            >
              <LuPlus className="h-4 w-4" aria-hidden />
              <span>{atLimit ? "Request higher limit" : "Create Community"}</span>
            </Link>
          ) : null}
        </div>
      </div>

      {mineRes && !mineRes.success ? (
        <Notice tone="error" title="Could not load your communities">
          {mineRes.error ?? "Please refresh the page and try again."}
        </Notice>
      ) : null}

      {communities.length === 0 ? (
        <Card className="flex flex-col items-center py-12 text-center">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-charcoal-100 text-charcoal-500">
            <LuUsers className="h-6 w-6" aria-hidden />
          </span>
          <p className="text-base font-bold text-charcoal-900">No communities yet</p>
          <p className="mt-1 max-w-md text-xs text-charcoal-500">
            {canCreate
              ? "Create your first community to bring your registered runners together in a dedicated group chat."
              : "Browse public communities to request to join and chat with other runners."}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {canCreate ? (
              <Link
                href="/dashboard/communities/new"
                className="inline-flex items-center gap-1.5 rounded-btn bg-brand-red px-4 py-2 text-xs font-semibold text-white hover:bg-brand-red-dark"
              >
                <LuPlus className="h-4 w-4" aria-hidden />
                <span>Create Community</span>
              </Link>
            ) : null}
            <Link
              href="/community"
              className="inline-flex items-center gap-1.5 rounded-btn border border-charcoal-300 bg-white px-4 py-2 text-xs font-semibold text-charcoal-800 hover:bg-charcoal-100"
            >
              <span>Discover Communities</span>
            </Link>
          </div>
        </Card>
      ) : (
        <ul className="divide-y divide-charcoal-200 overflow-hidden rounded-card border border-charcoal-200 bg-white shadow-2xs">
          {communities.map((c) => {
            const chatHref = c.channelId ? `/chat?c=${c.channelId}` : `/community/${c.id}`;
            const isManager = c.myRole === "OWNER" || c.myRole === "ADMIN";
            return (
              <li key={c.id}>
                <article className="relative flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-charcoal-50/80 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5 sm:py-4">
                  <div className="flex min-w-0 flex-1 items-start gap-3.5 sm:items-center">
                    <Avatar name={c.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-base font-bold text-charcoal-900">
                          <Link
                            href={chatHref}
                            className="after:absolute after:inset-0 focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-brand-red"
                          >
                            {c.name}
                          </Link>
                        </h2>
                        {c.myRole ? <Badge tone="brand">{roleLabel(c.myRole)}</Badge> : null}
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
                      <p className="mt-0.5 truncate text-xs text-charcoal-600">
                        <span className="font-semibold text-charcoal-800">{c.clubName}</span>
                        {c.description ? <span className="text-charcoal-500"> · {c.description}</span> : null}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-0.5 text-xs text-charcoal-500">
                        <span className="inline-flex min-w-0 items-center gap-1">
                          <LuMapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
                          <span className="truncate">{c.ground ? `${c.ground.name}, ${c.city}` : c.city}</span>
                        </span>
                        {isManager && c.ground === null ? (
                          <Link href={`/dashboard/communities/${c.id}?tab=settings#ground`} className="relative z-10 font-semibold text-brand-red hover:underline">
                            Add where you run
                          </Link>
                        ) : null}
                        <span className="inline-flex items-center gap-1">
                          <LuUsers className="h-3.5 w-3.5" aria-hidden /> {c.memberCount} / {c.maxMembers} members
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="relative z-10 flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                    {isManager ? (
                      <Link
                        href={`/dashboard/communities/${c.id}?tab=attendance`}
                        className="inline-flex items-center justify-center gap-1.5 rounded-btn border border-charcoal-300 bg-white px-3.5 py-2 text-xs font-semibold text-charcoal-800 hover:bg-charcoal-100"
                      >
                        <LuCalendarCheck className="h-3.5 w-3.5" aria-hidden />
                        <span>Attendance</span>
                      </Link>
                    ) : (
                      <Link
                        href={`/community/${c.id}`}
                        className="inline-flex items-center justify-center gap-1.5 rounded-btn border border-charcoal-300 bg-white px-3.5 py-2 text-xs font-semibold text-charcoal-800 hover:bg-charcoal-100"
                      >
                        <LuUsers className="h-3.5 w-3.5" aria-hidden />
                        <span>View community</span>
                      </Link>
                    )}
                    <Link
                      href={chatHref}
                      className="inline-flex items-center justify-center gap-1.5 rounded-btn bg-brand-red px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-red-dark"
                    >
                      <LuMessageCircle className="h-3.5 w-3.5" aria-hidden />
                      <span>Open Chat</span>
                    </Link>
                    {isManager ? (
                      <Link
                        href={c.pendingRequests > 0 ? `/dashboard/communities/${c.id}?tab=requests` : `/dashboard/communities/${c.id}`}
                        className="inline-flex items-center justify-center gap-1.5 rounded-btn border border-charcoal-300 bg-white px-3.5 py-2 text-xs font-semibold text-charcoal-800 hover:bg-charcoal-100"
                      >
                        <LuSettings className="h-3.5 w-3.5" aria-hidden />
                        <span>Manage</span>
                        {c.pendingRequests > 0 ? (
                          <span className="rounded-full bg-brand-red px-1.5 text-[11px] leading-4 text-white">{c.pendingRequests}</span>
                        ) : null}
                      </Link>
                    ) : null}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
