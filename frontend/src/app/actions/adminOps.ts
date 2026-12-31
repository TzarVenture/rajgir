"use server";

import { revalidatePath, updateTag } from "next/cache";
import {
  api,
  type ApiInfluencerDecision,
  type ApiInfluencerProfileInput,
  type ApiRecordPaymentInput,
  type ApiReferralLinkInput,
  type ApiReferralLinkUpdate,
  type ApiSocialAccountInput,
  type CallContext,
} from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { CONTENT_CACHE_TAG } from "@/lib/api";
import { RACE_CATEGORIES_TAG } from "@/lib/raceCategories.server";
import type { ActionResult } from "@/app/actions/dashboard";

/**
 * Admin console server actions. Each one forwards to the staff-only NestJS admin API (which enforces
 * roles and validation) and refreshes the admin console. All of them share one wrapper so session
 * handling, error messages and revalidation behave the same everywhere.
 */
const SIGNED_OUT = "Your session has ended. Please sign in again.";

type ApiCall<T> = (ctx: CallContext) => Promise<{ success: boolean; data?: T; error?: string }>;

async function adminCall<T>(call: ApiCall<T>, fallbackError: string): Promise<{ success: true; data: T | undefined } | { success: false; error: string }> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await call(ctx);
  if (!res.success) return { success: false, error: res.error ?? fallbackError };
  // Every console page is a dynamic route under /admin; refresh them all.
  revalidatePath("/admin", "layout");
  return { success: true, data: res.data };
}

async function adminAction(call: ApiCall<unknown>, fallbackError: string): Promise<ActionResult> {
  const res = await adminCall(call, fallbackError);
  return res.success ? { success: true } : res;
}

// ---------- Registrations, bibs, kits ----------

export async function adminAllotBibAction(registrationNumber: string, bibNumber: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.allotBib(registrationNumber, { bibNumber }, ctx), "Could not allot bib.");
}

export async function adminBulkAllotBibsAction(items: Array<{ registrationNumber: string; bibNumber: string }>): Promise<{
  success: boolean;
  error?: string;
  updatedCount?: number;
  skippedCount?: number;
  assignments?: Array<{ registrationNumber: string; bibNumber: string }>;
  skipped?: Array<{ registrationNumber: string; reason: string }>;
}> {
  const res = await adminCall((ctx) => api.admin.bulkAllotBibs(items, ctx), "Could not bulk-allot bibs.");
  if (!res.success) return res;
  return {
    success: true,
    updatedCount: res.data?.updatedCount ?? 0,
    skippedCount: res.data?.skippedCount ?? 0,
    assignments: res.data?.assignments ?? [],
    skipped: res.data?.skipped ?? [],
  };
}

export async function adminMarkKitCollectedAction(registrationNumber: string, collectedBy = "SELF"): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.markKitCollected(registrationNumber, collectedBy, ctx), "Could not mark kit collected.");
}

export async function adminUndoKitCollectedAction(registrationNumber: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.undoKitCollected(registrationNumber, ctx), "Could not undo kit pickup.");
}

// ---------- Volunteers, influencers, incidents, users ----------

export async function adminApproveVolunteerAction(id: string, version?: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.approveVolunteer(id, ctx, version), "Could not approve volunteer.");
}

export async function adminRejectVolunteerAction(id: string, note?: string, version?: string): Promise<ActionResult> {
  const reason = typeof note === "string" && note.trim() ? note.trim().slice(0, 300) : undefined;
  return adminAction((ctx) => api.admin.rejectVolunteer(id, ctx, reason, version), "Could not reject volunteer.");
}

/** The influencer sees the reason; the API requires one to reject or suspend. */
export async function adminReviewInfluencerAction(id: string, decision: ApiInfluencerDecision, reason?: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.reviewInfluencer(id, decision, reason?.trim() || undefined, ctx), "Could not review influencer.");
}

export async function adminCreateInfluencerAction(payload: {
  account: { firstName: string; lastName: string; email: string; mobile: string; password: string };
  registration: ApiInfluencerProfileInput & { socialAccounts: ApiSocialAccountInput[] };
}): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.createInfluencer(payload, ctx), "Could not add the influencer.");
}

export async function adminUpdateInfluencerAction(id: string, payload: Partial<ApiInfluencerProfileInput> & { adminNotes?: string }): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.updateInfluencer(id, payload, ctx), "Could not save the influencer.");
}

export async function adminDeleteInfluencerAction(id: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.deleteInfluencer(id, ctx), "Could not remove the influencer.");
}

export async function adminAddInfluencerAccountAction(id: string, payload: ApiSocialAccountInput): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.addInfluencerAccount(id, payload, ctx), "Could not add the social account.");
}

export async function adminUpdateInfluencerAccountAction(
  id: string,
  accountId: string,
  payload: Partial<ApiSocialAccountInput> & { checked?: boolean },
): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.updateInfluencerAccount(id, accountId, payload, ctx), "Could not save the social account.");
}

export async function adminDeleteInfluencerAccountAction(id: string, accountId: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.deleteInfluencerAccount(id, accountId, ctx), "Could not remove the social account.");
}

export async function adminRefreshInfluencerAccountAction(id: string, accountId: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.refreshInfluencerAccount(id, accountId, ctx), "Could not fetch the numbers.");
}

export async function adminSetReferralAccessAction(id: string, payload: { enabled?: boolean; maxLinks?: number }): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.setReferralAccess(id, payload, ctx), "Could not change referral access.");
}

export async function adminCreateReferralLinkAction(id: string, payload: ApiReferralLinkInput): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.createReferralLink(id, payload, ctx), "Could not create the link.");
}

export async function adminRecordInfluencerPaymentAction(id: string, payload: ApiRecordPaymentInput): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.recordInfluencerPayment(id, payload, ctx), "Could not record the payment.");
}

export async function adminUpdateInfluencerPaymentAction(id: string, paymentId: string, payload: Partial<ApiRecordPaymentInput>): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.updateInfluencerPayment(id, paymentId, payload, ctx), "Could not save the payment.");
}

export async function adminDeleteReferralLinkAction(linkId: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.deleteReferralLink(linkId, ctx), "Could not delete the link.");
}

export async function adminCancelInfluencerPaymentAction(id: string, paymentId: string, reason: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.cancelInfluencerPayment(id, paymentId, reason, ctx), "Could not cancel the payment.");
}

export async function adminUpdateReferralLinkAction(linkId: string, payload: ApiReferralLinkUpdate): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.updateReferralLink(linkId, payload, ctx), "Could not save the link.");
}

export async function adminUpdateIncidentAction(id: string, status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED", resolutionNote?: string, version?: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.updateIncident(id, { status, resolutionNote, version }, ctx), "Could not update incident.");
}

export async function adminCreateUserAction(payload: {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  password: string;
  role?: string;
  designation?: string;
}): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.createUser(payload, ctx), "Could not create user.");
}

export async function adminUpdateUserAction(
  userId: string,
  payload: {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    role?: string;
    status?: string;
  },
): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.updateUser(userId, payload, ctx), "Could not update user.");
}

export async function adminDeleteUserAction(userId: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.deleteUser(userId, ctx), "Could not delete user.");
}

export async function adminSetUserStatusAction(userId: string, status: "ACTIVE" | "SUSPENDED"): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.setUserStatus(userId, status, ctx), "Could not update user status.");
}

// ---------- Approvals ----------

export async function adminReviewApplicationAction(
  type: "corporate" | "school" | "sponsor" | "vendor" | "tourism",
  id: string,
  decision: "approve" | "reject",
): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.reviewApplication(type, id, decision, ctx), "Could not review application.");
}

export async function adminAllocateVendorStallAction(
  id: string,
  payload: { stallNumber: string; expoZone?: string | null; fee?: number; moveInSlot?: string | null; adminNotes?: string | null },
): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.allocateVendorStall(id, payload, ctx), "Could not allocate vendor stall.");
}

export async function adminVendorComplianceAction(id: string, verified: boolean, note?: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.vendorCompliance(id, { verified, note }, ctx), "Could not update vendor compliance.");
}

export async function adminUnassignStallAction(stallId: string, refund: boolean, reason?: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.unassignStall(stallId, { refund, reason }, ctx), "Could not take the stall back.");
}

export async function adminRefundStallOrderAction(orderId: string, reference: string, note?: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.refundStallOrder(orderId, { reference, note }, ctx), "Could not record the refund.");
}

export async function adminReleaseExpoStallsAction(payload: {
  stallNumbers: string[];
  expoZone: string;
  stallSize: string;
  allowedCategory?: string | null;
  fee: number;
  powerFee?: number | null;
  moveInSlot?: string | null;
  notes?: string | null;
  mapsLink?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.releaseStalls(payload, ctx), "Could not release expo stalls.");
}

export async function adminUpdateExpoStallStatusAction(id: string, status: "AVAILABLE" | "DISABLED"): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.updateStallStatus(id, status, ctx), "Could not update stall status.");
}

export async function adminDeleteExpoStallAction(id: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.deleteStall(id, ctx), "Could not delete expo stall.");
}

export async function adminReviewQuotaAppealAction(
  type: "team" | "corporate" | "school",
  id: string,
  decision: "approve" | "reject",
  approvedQuota?: number,
): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.reviewQuotaAppeal(type, id, { decision, approvedQuota }, ctx), "Could not review the quota appeal.");
}

export async function adminGetGroupRunnersAction(orgUserId: string) {
  const ctx = await authContext();
  if (!ctx) return { ok: false as const, error: "Your session has expired. Please sign in again." };
  const res = await api.admin.groupRunners(orgUserId, ctx);
  if (!res.success || !res.data) {
    return { ok: false as const, error: res.error ?? "Could not load runners for this organisation." };
  }
  return { ok: true as const, data: res.data };
}

export async function adminUpdateGroupQuotaAction(orgUserId: string, maxRunnerQuota: number): Promise<ActionResult> {
  return adminAction(
    (ctx) => api.admin.updateGroupQuota(orgUserId, maxRunnerQuota, ctx),
    "Could not update runner quota.",
  );
}

export async function adminUpdateGroupStatusAction(
  orgUserId: string,
  status: "ACTIVE" | "SUSPENDED",
  reason?: string,
): Promise<ActionResult> {
  return adminAction(
    (ctx) => api.admin.updateGroupStatus(orgUserId, status, ctx, reason),
    "Could not update organisation status.",
  );
}

export async function adminReviewRunnerAppealAction(
  id: string,
  decision: "approve" | "reject",
  hoursValid = 48,
  note?: string,
): Promise<ActionResult> {
  return adminAction(
    (ctx) => api.admin.reviewRunnerAppeal(id, { decision, hoursValid, note }, ctx),
    "Could not review the runner appeal.",
  );
}

export async function adminDeleteRunnerAppealAction(id: string): Promise<ActionResult> {
  return adminAction(
    (ctx) => api.admin.deleteRunnerAppeal(id, ctx),
    "Could not delete the late-entry appeal.",
  );
}

export async function adminReviewSponsorOfferAction(
  id: string,
  decision: "approve" | "discuss" | "reject",
  note?: string,
  version?: string,
): Promise<ActionResult> {
  return adminAction(
    (ctx) => api.admin.reviewSponsorOffer(id, { decision, note, ...(version ? { version } : {}) }, ctx),
    "Could not review sponsor offer.",
  );
}

export async function adminDeleteSponsorOfferAction(id: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.deleteSponsorOffer(id, ctx), "Could not delete sponsor offer.");
}

export async function adminReviewSponsorGiveawayAction(
  id: string,
  decision: "approve" | "discuss" | "reject",
  note?: string,
  isActive?: boolean,
  version?: string,
): Promise<ActionResult> {
  return adminAction(
    (ctx) => api.admin.reviewSponsorGiveaway(id, { decision, note, isActive, ...(version ? { version } : {}) }, ctx),
    "Could not review sponsor giveaway.",
  );
}

export async function adminDeleteSponsorGiveawayAction(id: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.deleteSponsorGiveaway(id, ctx), "Could not delete sponsor giveaway.");
}

// ---------- Events, payments, content, support, platform ----------

export async function adminUpsertEventAction(payload: {
  id?: string;
  distance: string;
  title: string;
  fee: number;
  minAge: number;
  startTime: string;
  cutoffMinutes: number;
  capacity: number;
  isTimed: boolean;
  isActive: boolean;
  /** ISO date-times; null = no limit on that side. */
  registrationOpensAt: string | null;
  registrationClosesAt: string | null;
  description?: string | null;
  terrain?: string | null;
  imageUrl?: string | null;
  perks?: string[];
  /** Race location. With no coordinates but a link, the API reads them from the link; neither clears it. */
  mapsLink?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  locationName?: string | null;
  locationDirections?: string | null;
  checkInRadiusM?: number;
}): Promise<ActionResult> {
  const res = await adminAction((ctx) => api.admin.upsertEvent(payload, ctx), "Could not save event category.");
  if (res.success) refreshPublicCategories();
  return res;
}

export async function adminDeleteEventAction(id: string): Promise<ActionResult> {
  const res = await adminAction((ctx) => api.admin.deleteEvent(id, ctx), "Could not delete event category.");
  if (res.success) refreshPublicCategories();
  return res;
}

/**
 * Race categories are shown on the home page, races page, registration and organisation rosters.
 * After a change, expire their cached copy so the next visitor sees it straight away.
 */
function refreshPublicCategories() {
  updateTag(RACE_CATEGORIES_TAG);
  revalidatePath("/", "layout");
}

export async function adminCreatePaymentAction(payload: Record<string, unknown>): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.createPayment(payload, ctx), "Could not record payment.");
}

export async function adminUpdatePaymentStatusAction(id: string, status: "CAPTURED" | "PENDING" | "REFUNDED"): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.updatePaymentStatus(id, status, ctx), "Could not update payment status.");
}

export async function adminUpsertCmsAction(payload: { slug: string; title: string; section: string; content: string; isPublished: boolean }): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.upsertCms(payload, ctx), "Could not save CMS block.");
}

export async function adminCreateNotificationAction(payload: { title: string; channel: string; audience: string; message: string; sendNow?: boolean }): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.createNotification(payload, ctx), "Could not create campaign.");
}

export async function adminSendNotificationAction(id: string): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.sendNotification(id, ctx), "Could not send campaign.");
}

export async function adminCreateSupportAction(payload: {
  requesterName: string;
  requesterEmail: string;
  category: string;
  subject: string;
  message: string;
  priority?: string;
}): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.createSupport(payload, ctx), "Could not create ticket.");
}

export async function adminUpdateSupportAction(id: string, payload: { status: string; assignedTo?: string; resolutionNote?: string }): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.updateSupport(id, payload, ctx), "Could not update ticket.");
}

export async function adminUpdatePermissionAction(id: string, payload: Record<string, unknown>): Promise<ActionResult> {
  return adminAction((ctx) => api.admin.updatePermissions(id, payload, ctx), "Could not update permissions.");
}

export async function adminUpsertSettingAction(payload: { key: string; value: string; category?: string; description?: string }): Promise<ActionResult> {
  const result = await adminAction((ctx) => api.admin.upsertSetting(payload, ctx), "Could not save setting.");
  // Runner pages show the event settings from a cache.
  updateTag(CONTENT_CACHE_TAG);
  return result;
}
