"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteCommunityAdminAction, freezeCommunityAction, reviewCommunityLimitAction } from "@/app/actions/adminCommunities";
import { Badge, Button, Modal, Notice } from "@/components/ui";
import type { ApiAdminCommunity, ApiAdminCommunityFilter, ApiAdminCommunityList } from "@/lib/api";
import { AdminTable, formatDateTime, td } from "./shared";

const MAX_LIMIT = 1000;

const roleText = (role: string | null) => (role ? role.replace(/_/g, " ").toLowerCase() : "user");

function href(filter: ApiAdminCommunityFilter, query: string, page = 1) {
  const params = new URLSearchParams();
  if (filter !== "all") params.set("filter", filter);
  if (query) params.set("q", query);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return `/admin/communities${qs ? `?${qs}` : ""}`;
}

type Dialog =
  | { kind: "appeal"; community: ApiAdminCommunity }
  | { kind: "freeze"; community: ApiAdminCommunity }
  | { kind: "delete"; community: ApiAdminCommunity };

/** Communities for staff: filter, review member-limit appeals, freeze or unfreeze, and delete. */
export function CommunitiesAdminView({ data, error, filter, query }: { data: ApiAdminCommunityList | null; error: string | null; filter: ApiAdminCommunityFilter; query: string }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const filters: Array<{ value: ApiAdminCommunityFilter; label: string }> = [
    { value: "all", label: "All" },
    { value: "appeals", label: `Limit appeals${data && data.pendingAppeals > 0 ? ` (${data.pendingAppeals})` : ""}` },
    { value: "frozen", label: "Frozen" },
    { value: "deleted", label: "Deleted" },
  ];

  function unfreeze(c: ApiAdminCommunity) {
    setActionError(null);
    startTransition(async () => {
      const res = await freezeCommunityAction(c.id, false);
      if (!res.success) return setActionError(res.error ?? "Could not unfreeze the community.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">Communities</h1>
        <p className="mt-1 text-sm text-charcoal-600">
          Every community, public and private. A community holds 100 members by default; owners can ask for more. Freezing hides it from Discover, stops new members and makes its chat read-only.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter communities" className="flex flex-wrap gap-2">
          {filters.map((f) => (
            <Link
              key={f.value}
              href={href(f.value, query)}
              aria-current={f.value === filter ? "page" : undefined}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${f.value === filter ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"}`}
            >
              {f.label}
            </Link>
          ))}
        </nav>
        <form method="get" action="/admin/communities" role="search" className="w-full sm:w-72">
          {filter !== "all" ? <input type="hidden" name="filter" value={filter} /> : null}
          <label>
            <span className="sr-only">Search communities</span>
            <input name="q" type="search" defaultValue={query} maxLength={60} placeholder="Search name, organisation, city or ground" className="h-10 w-full rounded-lg border border-charcoal-300 px-3 text-sm" />
          </label>
        </form>
      </div>

      {error ? <Notice tone="warning">{error}</Notice> : null}
      {actionError ? <Notice tone="error">{actionError}</Notice> : null}

      <AdminTable columns={["Community", "Owner", "Members", "Status", "Limit appeal", "Created", ""]} empty="No communities." isEmpty={!data || data.communities.length === 0} caption="Communities">
        {data?.communities.map((c) => (
          <tr key={c.id}>
            <td className={`${td} max-w-xs`}>
              <p className="font-semibold text-charcoal-900">{c.name}</p>
              <p className="truncate text-xs text-charcoal-500">
                {c.clubName} · {c.city}
              </p>
              <p className="truncate text-xs text-charcoal-500" title={c.groundName ?? undefined}>
                {c.groundName ? `Runs at: ${c.groundName}` : "No ground added yet"}
              </p>
            </td>
            <td className={td}>
              <p className="font-semibold text-charcoal-900">{c.owner.name}</p>
              <p className="text-xs text-charcoal-500">{c.owner.email}</p>
              <p className="text-xs capitalize text-charcoal-500">{roleText(c.owner.role)}</p>
            </td>
            <td className={`${td} whitespace-nowrap tabular-nums`}>
              {c.memberCount} / {c.maxMembers}
            </td>
            <td className={td}>
              <div className="flex flex-wrap gap-1">
                <Badge tone="neutral">{c.visibility === "PRIVATE" ? "Private" : "Public"}</Badge>
                {c.deletedAt ? <Badge tone="error">Deleted</Badge> : c.frozenAt ? <Badge tone="warning">Frozen</Badge> : <Badge tone="success">Active</Badge>}
              </div>
              {c.frozenReason && !c.deletedAt ? <p className="mt-1 max-w-[16rem] text-xs text-charcoal-500">{c.frozenReason}</p> : null}
            </td>
            <td className={`${td} max-w-xs`}>
              {c.limitAppeal.status === "NONE" ? (
                <span className="text-xs text-charcoal-400">-</span>
              ) : (
                <>
                  <Badge tone={c.limitAppeal.status === "PENDING" ? "warning" : c.limitAppeal.status === "APPROVED" ? "success" : "neutral"}>
                    {c.limitAppeal.status === "PENDING" ? `Asks for ${c.limitAppeal.requested}` : c.limitAppeal.status === "APPROVED" ? "Approved" : "Rejected"}
                  </Badge>
                  {c.limitAppeal.status === "PENDING" && c.limitAppeal.reason ? <p className="mt-1 line-clamp-2 text-xs text-charcoal-500">{c.limitAppeal.reason}</p> : null}
                </>
              )}
            </td>
            <td className={`${td} whitespace-nowrap text-charcoal-600`}>{formatDateTime(c.deletedAt ?? c.createdAt)}</td>
            <td className={`${td} text-right`}>
              {c.deletedAt ? null : (
                <div className="flex flex-wrap justify-end gap-1.5">
                  {c.limitAppeal.status === "PENDING" ? (
                    <Button type="button" size="sm" onClick={() => setDialog({ kind: "appeal", community: c })}>
                      Review appeal
                    </Button>
                  ) : null}
                  {c.frozenAt ? (
                    <Button type="button" variant="secondary" size="sm" disabled={pending} onClick={() => unfreeze(c)}>
                      Unfreeze
                    </Button>
                  ) : (
                    <Button type="button" variant="secondary" size="sm" onClick={() => setDialog({ kind: "freeze", community: c })}>
                      Freeze
                    </Button>
                  )}
                  <Button type="button" variant="secondary" size="sm" onClick={() => setDialog({ kind: "delete", community: c })}>
                    Delete
                  </Button>
                </div>
              )}
            </td>
          </tr>
        ))}
      </AdminTable>

      {data && data.totalPages > 1 ? (
        <div className="flex items-center justify-between text-sm text-charcoal-600">
          <span>
            Page {data.page} of {data.totalPages} ({data.total} communities)
          </span>
          <span className="flex gap-2">
            {data.page > 1 ? (
              <Link href={href(filter, query, data.page - 1)} className="rounded-lg border border-charcoal-200 px-3 py-1.5 font-semibold hover:border-charcoal-400">
                Previous
              </Link>
            ) : null}
            {data.page < data.totalPages ? (
              <Link href={href(filter, query, data.page + 1)} className="rounded-lg border border-charcoal-200 px-3 py-1.5 font-semibold hover:border-charcoal-400">
                Next
              </Link>
            ) : null}
          </span>
        </div>
      ) : null}

      {dialog?.kind === "appeal" ? <AppealDialog community={dialog.community} onClose={() => setDialog(null)} /> : null}
      {dialog && dialog.kind !== "appeal" ? <ReasonDialog kind={dialog.kind} community={dialog.community} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}

function AppealDialog({ community, onClose }: { community: ApiAdminCommunity; onClose: () => void }) {
  const router = useRouter();
  const [limit, setLimit] = useState(String(community.limitAppeal.requested ?? community.maxMembers + 1));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function decide(decision: "approve" | "reject") {
    setError(null);
    const n = Number.parseInt(limit, 10);
    if (decision === "approve" && (!Number.isInteger(n) || n <= community.maxMembers || n > MAX_LIMIT)) {
      return setError(`Enter a limit above ${community.maxMembers} and at most ${MAX_LIMIT}.`);
    }
    startTransition(async () => {
      const res = await reviewCommunityLimitAction(community.id, decision, decision === "approve" ? n : undefined);
      if (!res.success) return setError(res.error ?? "Could not save the decision.");
      onClose();
      router.refresh();
    });
  }

  return (
    <Modal open onClose={pending ? () => undefined : onClose} title={`Member limit: ${community.name}`}>
      <div className="space-y-3 text-sm">
        <p className="text-charcoal-700">
          {community.memberCount} members today, limit {community.maxMembers}. The owner asks for <strong>{community.limitAppeal.requested}</strong>.
        </p>
        {community.limitAppeal.reason ? <p className="whitespace-pre-wrap break-words rounded-lg bg-charcoal-50 px-3 py-2 text-charcoal-700">{community.limitAppeal.reason}</p> : null}
        <label className="block font-semibold text-charcoal-700">
          Limit to approve
          <input type="number" inputMode="numeric" min={community.maxMembers + 1} max={MAX_LIMIT} value={limit} onChange={(e) => setLimit(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-charcoal-300 px-3 text-sm font-normal" />
          <span className="mt-1 block text-xs font-normal text-charcoal-500">You can approve a different number than requested.</span>
        </label>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <div className="flex justify-end gap-2 border-t border-charcoal-200 pt-3">
          <Button type="button" variant="secondary" disabled={pending} onClick={() => decide("reject")}>
            Reject
          </Button>
          <Button type="button" disabled={pending} onClick={() => decide("approve")}>
            Approve
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function ReasonDialog({ kind, community, onClose }: { kind: "freeze" | "delete"; community: ApiAdminCommunity; onClose: () => void }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const text = reason.trim();
    if (text.length < 3) return setError("Give a reason (at least 3 characters). The owner will see it.");
    startTransition(async () => {
      const res = kind === "freeze" ? await freezeCommunityAction(community.id, true, text) : await deleteCommunityAdminAction(community.id, text);
      if (!res.success) return setError(res.error ?? "Could not update the community.");
      onClose();
      router.refresh();
    });
  }

  return (
    <Modal open onClose={pending ? () => undefined : onClose} title={kind === "freeze" ? `Freeze ${community.name}?` : `Delete ${community.name}?`}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        <p className="text-charcoal-700">
          {kind === "freeze"
            ? "It disappears from Discover, no one new can join, and its group chat becomes read-only. You can unfreeze it later."
            : "The community and its group chat close for everyone. Messages are kept for moderation records. The owner can start a new community. This cannot be undone."}
        </p>
        <label className="block font-semibold text-charcoal-700">
          Reason (shown to the owner)
          <textarea value={reason} onChange={(e) => setReason(e.target.value.slice(0, 300))} rows={3} required minLength={3} maxLength={300} className="mt-1 w-full resize-none rounded-lg border border-charcoal-300 px-3 py-2 text-sm font-normal" />
        </label>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <div className="flex justify-end gap-2 border-t border-charcoal-200 pt-3">
          <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {kind === "freeze" ? "Freeze community" : "Delete community"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
