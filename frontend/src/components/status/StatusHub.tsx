"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { LuRotateCw, LuUserPlus } from "react-icons/lu";
import { Alert, secondary } from "@/components/community/ui";
import type { ApiStatusFeed } from "@/lib/api";
import { plural, timeAgo } from "@/lib/feed/format";
import MyStatuses from "./MyStatuses";
import StatusComposer from "./StatusComposer";
import StatusRing from "./StatusRing";
import StatusViewer from "./StatusViewer";
import { useStatuses } from "./useStatuses";

const ME = "me";

/** The status page: share one, look after my own, and see those of my connections. */
export default function StatusHub({ me, initial, error }: { me: { name: string; avatarUrl?: string | null }; initial: ApiStatusFeed; error: string | null }) {
  const { feed, now, refresh, markSeen, remove, add, replace } = useStatuses(initial);
  const [open, setOpen] = useState<{ person: string; status?: string } | null>(null);
  const [notice, setNotice] = useState<{ tone: "good" | "bad"; text: string } | null>(error ? { tone: "bad", text: error } : null);
  const [loading, setLoading] = useState(false);
  const close = useCallback(() => setOpen(null), []);

  async function reload() {
    setLoading(true);
    const ok = await refresh();
    setLoading(false);
    setNotice(ok ? null : { tone: "bad", text: "We couldn't load the statuses right now. Please try again in a moment." });
  }

  return (
    <div className="space-y-4">
      <StatusComposer
        onShared={(status) => {
          add(status);
          setNotice({ tone: "good", text: "Your status is live for 24 hours." });
        }}
      />
      {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}

      <MyStatuses
        statuses={feed.mine}
        now={now}
        onOpen={(status) => setOpen({ person: ME, status })}
        onChanged={(status) => {
          replace(status);
          setNotice({ tone: "good", text: "Your status was updated." });
        }}
        onDeleted={(id) => {
          remove(id);
          setNotice({ tone: "good", text: "Your status was deleted." });
        }}
      />

      <section aria-labelledby="status-people" className="rounded-xl border border-[var(--rd-line)] bg-white p-4 sm:p-5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 id="status-people" className="text-[16px] font-semibold text-[var(--rd-ink)]">
            Your connections
          </h2>
          <button type="button" className={`${secondary} !px-3`} disabled={loading} onClick={() => void reload()}>
            <LuRotateCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden /> Refresh
          </button>
        </div>
        {feed.people.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="max-w-sm text-[14px] text-[var(--rd-text)]">No statuses yet. When you connect with a runner, their statuses appear here.</p>
            <Link href="/dashboard/runner/connect" className={secondary}>
              <LuUserPlus className="h-4 w-4" aria-hidden /> Find runners
            </Link>
          </div>
        ) : (
          <ul>
            {feed.people.map((p) => (
              <li key={p.person.id}>
                <button type="button" onClick={() => setOpen({ person: p.person.id })} className="flex w-full cursor-pointer items-center gap-4 rounded-lg px-1.5 py-2.5 text-left hover:bg-[var(--rd-soft)]">
                  <StatusRing name={p.person.name} src={p.person.avatarUrl} ring={p.hasUnseen ? "new" : "seen"} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-[var(--rd-ink)]">{p.person.name}</span>
                    <span className="block text-[13px] text-[var(--rd-mute)]" suppressHydrationWarning>
                      {plural(p.statuses.length, "update")} · {timeAgo(p.latestAt, now)}
                    </span>
                  </span>
                  {p.hasUnseen ? <span className="rounded-full bg-[var(--rd-accent-soft)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--rd-accent-dark)]">New</span> : null}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {open?.person === ME ? (
        <StatusViewer mine groups={[{ person: { id: ME, name: me.name, avatarUrl: me.avatarUrl ?? null }, statuses: feed.mine }]} startPersonId={ME} startStatusId={open.status} onRefresh={refresh} onClose={close} />
      ) : open ? (
        <StatusViewer groups={feed.people} startPersonId={open.person} onSeen={markSeen} onRefresh={refresh} onReported={remove} onClose={close} />
      ) : null}
    </div>
  );
}
