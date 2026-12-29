"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { LuSearch, LuX } from "react-icons/lu";
import { loadConnectionsAction, searchRunnersAction, unblockRunnerAction } from "@/app/actions/connections";
import { Alert, field, secondary } from "@/components/community/ui";
import { Avatar } from "@/components/profile/Avatar";
import type { ApiConnection, ApiConnectionList, ApiConnectionSummary, ApiRunnerCard, ApiRunnerRef } from "@/lib/api";
import { CONNECT_TABS, type ConnectTab } from "@/lib/connect/tabs";
import RunnerCard from "./RunnerCard";

export interface ConnectData {
  /** The tab's own list: suggestions, requests or connections. */
  people: ApiRunnerCard[];
  cursor: string | null;
  /** Requests tab: the ones I sent. */
  sent: ApiRunnerCard[];
  sentCursor: string | null;
  blocked: ApiRunnerRef[];
  error: string | null;
}

const EMPTY: Record<ConnectTab, string> = {
  discover: "No suggestions right now. Search for a runner by name, or join a community to meet more.",
  requests: "No requests are waiting for you.",
  connections: "You have no connections yet.",
  blocked: "You have not blocked anyone.",
};

export default function ConnectHub({ tab, summary, initial }: { tab: ConnectTab; summary: ApiConnectionSummary | null; initial: ConnectData }) {
  const router = useRouter();
  const [people, setPeople] = useState(initial.people);
  const [sent, setSent] = useState(initial.sent);
  const [blocked, setBlocked] = useState(initial.blocked);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ q: string; people: ApiRunnerCard[]; error: string | null } | null>(null);
  const [notice, setNotice] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const q = query.trim();
  const searching = q.length >= 2;
  const wanted = useRef("");
  useEffect(() => {
    wanted.current = q;
    if (q.length < 2) return;
    const timer = setTimeout(async () => {
      const res = await searchRunnersAction(q).catch(() => null);
      if (wanted.current !== q) return; // a newer search has started
      setFound({ q, people: res?.data?.people ?? [], error: res?.success ? null : (res?.error ?? "The search did not work. Please try again.") });
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);

  /** Shows the new relationship on every copy of the card; `gone` takes the person out of the lists. */
  const onChanged = useCallback(
    (id: string, connection: ApiConnection, text: string, gone?: "list" | "everywhere") => {
      const update = (list: ApiRunnerCard[]) => list.map((p) => (p.id === id ? { ...p, ...connection } : p));
      const drop = (list: ApiRunnerCard[]) => list.filter((p) => p.id !== id);
      setPeople(gone ? drop : update);
      setSent(gone === "everywhere" ? drop : update);
      setFound((f) => f && { ...f, people: (gone === "everywhere" ? drop : update)(f.people) });
      setNotice({ tone: "good", text });
      router.refresh(); // the counts on the tabs
    },
    [router],
  );
  const onError = useCallback((text: string) => setNotice({ tone: "bad", text }), []);

  async function unblock(person: ApiRunnerRef) {
    setBusy(person.id);
    const res = await unblockRunnerAction(person.id).catch(() => null);
    setBusy(null);
    if (!res?.success) return onError(res?.error ?? "That did not work. Please try again.");
    setBlocked((list) => list.filter((p) => p.id !== person.id));
    setNotice({ tone: "good", text: `${person.name} is unblocked. You can connect again.` });
  }

  const cards = (list: ApiRunnerCard[]) => (
    <ul className="divide-y divide-[var(--rd-line)] rounded-xl border border-[var(--rd-line)] bg-white">
      {list.map((p) => (
        <RunnerCard key={p.id} person={p} tab={searching ? null : tab} onChanged={onChanged} onError={onError} />
      ))}
    </ul>
  );
  const nothing = (text: string) => <p className="rounded-xl border border-[var(--rd-line)] bg-white px-4 py-10 text-center text-[14px] text-[var(--rd-text)]">{text}</p>;
  const heading = "mb-2 text-[15px] font-semibold text-[var(--rd-ink)]";

  return (
    <div className="space-y-4">
      <div className="relative">
        <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--rd-mute)]" aria-hidden />
        <input type="search" className={`${field} !pl-9 !pr-11`} value={query} maxLength={80} onChange={(e) => setQuery(e.target.value)} aria-label="Search runners by name" placeholder="Search runners by name" />
        {query ? (
          <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-0 top-0 flex h-11 w-11 cursor-pointer items-center justify-center text-[var(--rd-mute)] hover:text-[var(--rd-ink)] sm:h-10">
            <LuX className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
      </div>

      {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}

      {searching ? (
        <section aria-label="Search results" aria-busy={found?.q !== q}>
          {found?.q !== q ? nothing("Searching") : found.error ? <Alert tone="bad">{found.error}</Alert> : found.people.length ? cards(found.people) : nothing(`No runner found for “${q}”.`)}
        </section>
      ) : (
        <>
          <nav aria-label="Connections" className="flex gap-1 overflow-x-auto rounded-xl border border-[var(--rd-line)] bg-white p-1">
            {CONNECT_TABS.map((t) => {
              const count = t.count && summary ? summary[t.count] : 0;
              const active = t.key === tab;
              return (
                <Link
                  key={t.key}
                  href={t.key === "discover" ? "/dashboard/runner/connect" : `/dashboard/runner/connect?tab=${t.key}`}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[14px] font-medium ${active ? "bg-[var(--rd-accent-soft)] text-[var(--rd-accent-dark)]" : "text-[var(--rd-text)] hover:bg-[var(--rd-soft)]"}`}
                >
                  {t.label}
                  {count > 0 ? (
                    <span className={t.key === "requests" ? "rounded-full bg-[var(--rd-accent)] px-1.5 text-[12px] leading-5 text-white" : "text-[12px] text-[var(--rd-mute)]"}>{count}</span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          {initial.error ? (
            <div className="space-y-3 text-center">
              <Alert tone="bad">{initial.error}</Alert>
              <button type="button" className={secondary} onClick={() => window.location.reload()}>
                Try again
              </button>
            </div>
          ) : tab === "blocked" ? (
            blocked.length ? (
              <ul className="divide-y divide-[var(--rd-line)] rounded-xl border border-[var(--rd-line)] bg-white">
                {blocked.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                    <Avatar name={p.name} src={p.avatarUrl} size="md" />
                    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-[var(--rd-ink)]">{p.name}</span>
                    <button type="button" className={secondary} disabled={busy === p.id} onClick={() => void unblock(p)}>
                      Unblock
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              nothing(EMPTY.blocked)
            )
          ) : (
            <section>
              {tab === "discover" && people.length ? <h2 className={heading}>From your communities</h2> : null}
              {people.length ? cards(people) : nothing(EMPTY[tab])}
              {tab !== "discover" ? <More list={tab} cursor={initial.cursor} onLoaded={(more) => setPeople((l) => merge(l, more))} /> : null}
            </section>
          )}

          {tab === "requests" && sent.length ? (
            <section>
              <h2 className={heading}>Requests you sent</h2>
              {cards(sent)}
              <More list="sent" cursor={initial.sentCursor} onLoaded={(more) => setSent((l) => merge(l, more))} />
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

const merge = (list: ApiRunnerCard[], more: ApiRunnerCard[]) => [...list, ...more.filter((p) => !list.some((x) => x.id === p.id))];

function More({ list, cursor: first, onLoaded }: { list: ApiConnectionList; cursor: string | null; onLoaded: (people: ApiRunnerCard[]) => void }) {
  // Kept from the first load: refreshing the counts must not move the place already reached.
  const [cursor, setCursor] = useState(first);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!cursor) return null;

  async function load() {
    if (!cursor) return;
    setLoading(true);
    setError(null);
    const res = await loadConnectionsAction(list, cursor).catch(() => null);
    setLoading(false);
    if (!res?.success || !res.data) return setError(res?.error ?? "More runners could not be loaded.");
    setCursor(res.data.nextCursor);
    onLoaded(res.data.people);
  }

  return (
    <div className="mt-3 space-y-2 text-center">
      {error ? <Alert tone="bad">{error}</Alert> : null}
      <button type="button" className={secondary} disabled={loading} onClick={() => void load()}>
        {loading ? "Loading" : "Show more"}
      </button>
    </div>
  );
}
