import { api, type CallContext } from "@/lib/api";
import {
  APPEAL_KINDS,
  communityLimitRows,
  isOpenAppeal,
  lateEntryRows,
  memberLimitRows,
  profileRows,
  runnerLimitRows,
  sortAppeals,
  sponsorOfferRows,
  tourismPackageRows,
  volunteerAppealRows,
  type AppealKind,
  type AppealRow,
} from "@/lib/admin/appeals";

export type AppealStatusFilter = "pending" | "all";

/** One queue's rows (open ones only, or every one with a decision too). Errors come back as text, not throws. */
export async function loadAppeals(kind: AppealKind, status: AppealStatusFilter, ctx: CallContext): Promise<{ rows: AppealRow[]; error: string | null }> {
  const failed = (e?: string) => ({ rows: [], error: e ?? "Could not load these appeals." });
  let rows: AppealRow[];
  switch (kind) {
    case "profiles": {
      const res = await api.admin.applications(ctx);
      if (!res.success || !res.data) return failed(res.error);
      rows = profileRows(res.data);
      break;
    }
    case "runner-limit": {
      const res = await api.admin.quotaAppeals(ctx);
      if (!res.success || !res.data) return failed(res.error);
      rows = runnerLimitRows(res.data);
      break;
    }
    case "community-limit": {
      const res = await api.admin.communityQuotaAppeals(status, ctx);
      if (!res.success || !res.data) return failed(res.error);
      rows = communityLimitRows(res.data.appeals);
      break;
    }
    case "member-limit": {
      // One page of communities is 24; open appeals are rarely more. Older decided ones beyond that are in Communities.
      const res = await api.admin.communities({ filter: status === "pending" ? "appeals" : "appeal-history" }, ctx);
      if (!res.success || !res.data) return failed(res.error);
      rows = memberLimitRows(res.data.communities);
      break;
    }
    case "late-entry": {
      const res = await api.admin.runnerAppeals(ctx);
      if (!res.success || !res.data) return failed(res.error);
      rows = lateEntryRows(res.data);
      break;
    }
    case "volunteer": {
      const res = await api.admin.volunteerAppeals(ctx);
      if (!res.success || !res.data) return failed(res.error);
      rows = volunteerAppealRows(res.data);
      break;
    }
    case "sponsor-offer": {
      const res = await api.admin.sponsorSubmissions(ctx);
      if (!res.success || !res.data) return failed(res.error);
      rows = sponsorOfferRows(res.data.offers);
      break;
    }
    case "tourism-package": {
      const res = await api.tourism.adminPackages(ctx);
      if (!res.success || !res.data) return failed(res.error);
      rows = tourismPackageRows(res.data);
      break;
    }
    default:
      return failed("Unknown appeal type.");
  }
  return { rows: sortAppeals(status === "pending" ? rows.filter((r) => isOpenAppeal(r.status)) : rows), error: null };
}

/** Every open item across all queues, oldest first, plus the queues that failed to load. */
export async function loadAllPending(ctx: CallContext): Promise<{ rows: AppealRow[]; failed: AppealKind[] }> {
  const results = await Promise.all(APPEAL_KINDS.map((k) => loadAppeals(k, "pending", ctx)));
  return {
    rows: sortAppeals(results.flatMap((r) => r.rows)),
    failed: APPEAL_KINDS.filter((_, i) => results[i].error !== null),
  };
}
