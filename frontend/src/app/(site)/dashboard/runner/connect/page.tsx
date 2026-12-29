import type { Metadata } from "next";
import { redirect } from "next/navigation";
import ConnectHub, { type ConnectData } from "@/components/connect/ConnectHub";
import { api, type CallContext } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";
import { type ConnectTab, connectTab } from "@/lib/connect/tabs";
import { FEED_ERRORS, feedError } from "@/lib/feed/errors";

export const metadata: Metadata = { title: "Connect with runners | Rajgir Marathon 2027" };

const EMPTY: ConnectData = { people: [], cursor: null, sent: [], sentCursor: null, blocked: [], error: null };
const problem = (res: { error?: string; statusCode?: number }) => feedError(res, "We couldn't load this list right now. Please try again in a moment.");

async function load(tab: ConnectTab, ctx: CallContext): Promise<ConnectData> {
  if (tab === "blocked") {
    const res = await api.connections.blocked(ctx);
    return { ...EMPTY, blocked: res.data?.people ?? [], error: res.success ? null : problem(res) };
  }
  if (tab === "discover") {
    const res = await api.connections.suggestions(ctx);
    return { ...EMPTY, people: res.data?.people ?? [], error: res.success ? null : problem(res) };
  }
  const [res, sent] = await Promise.all([api.connections.list(tab, undefined, ctx), tab === "requests" ? api.connections.list("sent", undefined, ctx) : null]);
  const failed = [res, sent].find((r) => r && !r.success);
  return {
    ...EMPTY,
    people: res.data?.people ?? [],
    cursor: res.data?.nextCursor ?? null,
    sent: sent?.data?.people ?? [],
    sentCursor: sent?.data?.nextCursor ?? null,
    error: failed ? problem(failed) : null,
  };
}

/** Runners find and connect with each other. ?tab=requests|connections|blocked */
export default async function ConnectPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser("/dashboard/runner/connect");
  if (user.role !== "RUNNER") redirect("/dashboard");
  const tab = connectTab((await searchParams).tab);
  const ctx = await authContext();
  const [summary, data] = ctx ? await Promise.all([api.connections.summary(ctx), load(tab, ctx)]) : [null, { ...EMPTY, error: FEED_ERRORS.signedOut }];

  return (
    <div className="rd !bg-transparent mx-auto w-full max-w-[800px] text-[var(--rd-ink)]">
      <h1 className="text-[22px] font-semibold leading-8 tracking-[-0.02em] sm:text-[26px]">Connect with runners</h1>
      <p className="mb-4 mt-1 text-[14px] text-[var(--rd-text)]">Connect with runners to see each other&apos;s status. They need to accept your request first.</p>
      {/* A new tab starts a new list. */}
      <ConnectHub key={tab} tab={tab} summary={summary?.data ?? null} initial={data} />
    </div>
  );
}
