"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { LuPlus, LuUserPlus } from "react-icons/lu";
import type { ApiStatusFeed } from "@/lib/api";
import StatusRing from "./StatusRing";
import StatusViewer from "./StatusViewer";
import { useStatuses } from "./useStatuses";

const ME = "me";
const cell = "flex w-[84px] shrink-0 cursor-pointer flex-col items-center gap-2 rounded-lg px-1 py-1.5 text-center hover:bg-[var(--rd-soft)]";
const label = "w-full truncate text-[12px] leading-4 text-[var(--rd-text)]";

/** Top of the signed-in homepage, runners only: my status, then my connections. */
export default function StatusStrip({ me, initial }: { me: { name: string; avatarUrl?: string | null }; initial: ApiStatusFeed }) {
  const { feed, refresh, markSeen, remove } = useStatuses(initial);
  const [open, setOpen] = useState<string | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const mine = feed.mine.length > 0;

  return (
    <section aria-labelledby="status-strip" className="mb-4 rounded-xl border border-[var(--rd-line)] bg-white px-3 pb-2 pt-3 sm:px-4">
      <div className="mb-1 flex items-center justify-between px-1">
        <h2 id="status-strip" className="text-[15px] font-semibold text-[var(--rd-ink)]">
          Status
        </h2>
        <Link href="/status" className="flex h-8 items-center text-[13px] font-medium text-[var(--rd-accent-dark)] hover:underline">
          Open status page
        </Link>
      </div>
      <ul className="flex gap-1 overflow-x-auto pb-1">
        <li className="relative">
          {mine ? (
            <button type="button" className={cell} onClick={() => setOpen(ME)} aria-label="Open your status">
              <StatusRing name={me.name} src={me.avatarUrl} ring="seen" />
              <span className={label}>Your status</span>
            </button>
          ) : (
            <Link href="/status" className={cell}>
              <StatusRing name={me.name} src={me.avatarUrl} ring="none" />
              <span className={label}>Add status</span>
            </Link>
          )}
          <Link href="/status" tabIndex={mine ? 0 : -1} aria-hidden={!mine} aria-label="Add a status" className="absolute right-2 top-[46px] flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[var(--rd-accent)] text-white hover:bg-[var(--rd-accent-dark)]">
            <LuPlus className="h-4 w-4" aria-hidden />
          </Link>
        </li>
        {feed.people.map((p) => (
          <li key={p.person.id}>
            <button type="button" className={cell} onClick={() => setOpen(p.person.id)} aria-label={`Open the status of ${p.person.name}${p.hasUnseen ? ", new" : ""}`}>
              <StatusRing name={p.person.name} src={p.person.avatarUrl} ring={p.hasUnseen ? "new" : "seen"} />
              <span className={`${label} ${p.hasUnseen ? "font-semibold !text-[var(--rd-ink)]" : ""}`}>{p.person.name}</span>
            </button>
          </li>
        ))}
        <li>
          <Link href="/dashboard/runner/connect" className={cell}>
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--rd-soft)] text-[var(--rd-text)]">
              <LuUserPlus className="h-6 w-6" aria-hidden />
            </span>
            <span className={label}>Find runners</span>
          </Link>
        </li>
      </ul>

      {open === ME ? (
        <StatusViewer mine groups={[{ person: { id: ME, name: me.name, avatarUrl: me.avatarUrl ?? null }, statuses: feed.mine }]} startPersonId={ME} onRefresh={refresh} onClose={close} />
      ) : open ? (
        <StatusViewer groups={feed.people} startPersonId={open} onSeen={markSeen} onRefresh={refresh} onReported={remove} onClose={close} />
      ) : null}
    </section>
  );
}
