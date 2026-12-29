import {
  api,
  type ApiAdminApplications,
  type ApiAdminOverview,
  type ApiAdminPermissionProfile,
  type ApiAdminSponsorSubmissions,
  type ApiAdminUser,
  type ApiAuditLog,
  type ApiCmsBlock,
  type ApiEventCategoryConfig,
  type ApiExpoStall,
  type ApiAdminStallOrder,
  type ApiStallInterest,
  type ApiVendorStallAppeal,
  type ApiIncident,
  type ApiNotificationCampaign,
  type ApiNotificationFeed,
  type AnalyticsRangeQuery,
  type ApiPaymentAnalytics,
  type ApiPaymentTransaction,
  type ApiPlatformSetting,
  type ApiQuotaAppeal,
  type ApiAdminRunnerAppeal,
  type ApiRunnerRegistration,
  type ApiSupportTicket,
  type ApiVolunteer,
  type CallContext,
} from "@/lib/api";

/**
 * Data for one admin console section. Each section loads only what it shows (previously every
 * admin page fetched all 17 admin endpoints), and a failed load is reported instead of silently
 * rendering as an empty table.
 */
export type AdminInfluencer = Record<string, unknown> & {
  id: string;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
  primaryPlatform: string;
  followerCount: string;
  status: string | null;
};

export interface AdminSectionData {
  overview: ApiAdminOverview;
  runners: ApiRunnerRegistration[];
  /** Total registrations in the database (the list above is capped at ADMIN_LIST_LIMIT). */
  runnersTotal: number;
  volunteers: ApiVolunteer[];
  influencers: AdminInfluencer[];
  incidents: ApiIncident[];
  appeals: ApiQuotaAppeal[];
  runnerAppeals: ApiAdminRunnerAppeal[];
  sponsorSubmissions: ApiAdminSponsorSubmissions;
  applications: ApiAdminApplications;
  stalls: ApiExpoStall[];
  stallOrders: ApiAdminStallOrder[];
  stallInterests: ApiStallInterest[];
  vendorAppeals: ApiVendorStallAppeal[];
  users: ApiAdminUser[];
  events: ApiEventCategoryConfig[];
  payments: ApiPaymentTransaction[];
  /** Aggregates for the Revenue and Analytics pages (one request, for the range in the URL). */
  paymentAnalytics: ApiPaymentAnalytics;
  cms: ApiCmsBlock[];
  notifications: ApiNotificationCampaign[];
  notificationFeed: ApiNotificationFeed;
  support: ApiSupportTicket[];
  permissions: ApiAdminPermissionProfile[];
  auditLogs: ApiAuditLog[];
  settings: ApiPlatformSetting[];
}

export type AdminDataKey = keyof AdminSectionData;

export const EMPTY_OVERVIEW: ApiAdminOverview = {
  totalRunners: 0,
  runnersAwaitingRace: 0,
  kitsCollectedCount: 0,
  totalVolunteers: 0,
  totalInfluencers: 0,
  totalGroups: 0,
  openIncidentsCount: 0,
  pendingApprovalsCount: 0,
  pendingQuotaAppealsCount: 0,
  totalRevenue: 0,
  categoryBreakdown: [],
  tshirtBreakdown: [],
};

/** Placeholder until analytics load; `generatedAt === ""` means "not loaded". */
export const EMPTY_PAYMENT_ANALYTICS: ApiPaymentAnalytics = {
  range: { key: "12m", from: "", to: "", days: 0, timeZone: "Asia/Kolkata", previous: null },
  totals: {
    collected: 0,
    captured: 0,
    capturedCount: 0,
    gst: 0,
    capturedExGst: 0,
    organiserRevenue: 0,
    organiserRevenueExGst: 0,
    partnerPassThrough: 0,
    refunded: 0,
    refundedCount: 0,
    refundRatePct: 0,
    pending: 0,
    pendingCount: 0,
    transactions: 0,
  },
  previous: null,
  change: { captured: null, capturedCount: null, refunded: null },
  stats: { count: 0, mean: 0, median: 0, modes: [], modeCount: 0, min: 0, max: 0, p25: 0, p75: 0, p90: 0, stdDev: 0 },
  series: { daily: null, weekly: [], monthly: [] },
  bySource: [],
  byMethod: [],
  byCategory: [],
  byStatus: [],
  registrations: { count: 0, net: 0, gross: 0, baseFees: 0, addOns: 0, discounts: 0, averageNet: 0, byCategory: [] },
  generatedAt: "",
};

export const EMPTY_APPLICATIONS: ApiAdminApplications = { corporates: [], schools: [], sponsors: [], vendors: [], tourism: [] };
export const EMPTY_SPONSOR_SUBMISSIONS: ApiAdminSponsorSubmissions = { offers: [], giveaways: [] };

const EMPTY: AdminSectionData = {
  overview: EMPTY_OVERVIEW,
  runners: [],
  runnersTotal: 0,
  volunteers: [],
  influencers: [],
  incidents: [],
  appeals: [],
  runnerAppeals: [],
  sponsorSubmissions: EMPTY_SPONSOR_SUBMISSIONS,
  applications: EMPTY_APPLICATIONS,
  stalls: [],
  stallOrders: [],
  stallInterests: [],
  vendorAppeals: [],
  users: [],
  events: [],
  payments: [],
  paymentAnalytics: EMPTY_PAYMENT_ANALYTICS,
  cms: [],
  notifications: [],
  notificationFeed: { items: [], unreadCount: 0 },
  support: [],
  permissions: [],
  auditLogs: [],
  settings: [],
};

/** Upper bound for list endpoints the console reads in one request. */
export const ADMIN_LIST_LIMIT = 500;

/** Human label per data key, used in the "could not load" notice. */
const LABELS: Record<AdminDataKey, string> = {
  overview: "summary figures",
  runners: "registrations",
  runnersTotal: "registrations",
  volunteers: "volunteers",
  influencers: "influencers",
  incidents: "incidents",
  appeals: "quota appeals",
  runnerAppeals: "runner late-entry appeals",
  sponsorSubmissions: "sponsor offers & giveaways",
  applications: "partner applications",
  stalls: "expo stalls",
  stallOrders: "stall payments",
  stallInterests: "stall interests",
  vendorAppeals: "vendor appeals",
  users: "users",
  events: "race categories",
  payments: "payments",
  paymentAnalytics: "revenue analytics",
  cms: "content blocks",
  notifications: "notification campaigns",
  notificationFeed: "platform notifications",
  support: "support tickets",
  permissions: "admin permissions",
  auditLogs: "audit log",
  settings: "settings",
};

/** Which data each console section needs. Keys are the slugs in ADMIN_NAV. */
export const SECTION_DATA: Record<string, AdminDataKey[]> = {
  dashboard: ["overview", "runners", "auditLogs", "stalls"],
  "todays-registrations": ["runners"],
  // Exact server-side aggregates; previously summed in the browser from a capped list of 500 registrations.
  revenue: ["paymentAnalytics"],
  "check-ins": ["runners"],
  "live-race": ["incidents"],
  analytics: ["paymentAnalytics", "overview"],
  approvals: ["appeals", "runnerAppeals", "sponsorSubmissions", "applications", "volunteers", "influencers"],
  events: ["events"],
  registrations: ["runners", "runnerAppeals"],
  payments: ["payments"],
  partners: ["applications", "appeals", "sponsorSubmissions"],
  sponsors: ["applications", "sponsorSubmissions"],
  teams: ["applications", "appeals"],
  vendors: ["applications", "stalls", "stallOrders", "stallInterests", "vendorAppeals", "events"],
  "expo-stalls": ["stalls"],
  "stall-payments": ["stallOrders"],
  hotels: ["applications"],
  tourism: ["applications"],
  schools: ["applications", "appeals"],
  corporates: ["applications", "appeals"],
  influencers: ["influencers"],
  cms: ["cms"],
  notifications: ["notifications", "notificationFeed"],
  support: ["support"],
  reports: ["overview", "runners"],
  users: ["users"],
  roles: ["users"],
  permissions: ["permissions"],
  "audit-logs": ["auditLogs"],
  settings: ["settings"],
};

/** Page options a loader may need (from the URL), e.g. the analytics date range. */
export interface AdminSectionOptions {
  analyticsRange?: AnalyticsRangeQuery;
}

/** A loader returns the fields it fills (usually one; registrations also fill their total). */
type Loader = (ctx: CallContext, options: AdminSectionOptions) => Promise<{ ok: boolean; values?: Partial<AdminSectionData> }>;

function wrap<T>(key: AdminDataKey, promise: Promise<{ success: boolean; data?: T }>, pick: (d: T) => unknown = (d) => d) {
  return promise.then((r) =>
    r.success && r.data !== undefined ? { ok: true, values: { [key]: pick(r.data) } as Partial<AdminSectionData> } : { ok: false },
  );
}

const LOADERS: Record<Exclude<AdminDataKey, "runnersTotal">, Loader> = {
  overview: (ctx) => wrap("overview", api.admin.overview(ctx)),
  runners: (ctx) =>
    api.admin.runners(ctx, ADMIN_LIST_LIMIT).then((r) =>
      r.success && r.data ? { ok: true, values: { runners: r.data.runners, runnersTotal: r.data.total } } : { ok: false },
    ),
  volunteers: (ctx) => wrap("volunteers", api.admin.volunteers(ctx, ADMIN_LIST_LIMIT), (d) => d.volunteers),
  influencers: (ctx) => wrap("influencers", api.admin.influencers(ctx, ADMIN_LIST_LIMIT), (d) => d.influencers),
  incidents: (ctx) => wrap("incidents", api.admin.incidents(ctx)),
  appeals: (ctx) => wrap("appeals", api.admin.quotaAppeals(ctx)),
  runnerAppeals: (ctx) => wrap("runnerAppeals", api.admin.runnerAppeals(ctx)),
  sponsorSubmissions: (ctx) => wrap("sponsorSubmissions", api.admin.sponsorSubmissions(ctx)),
  applications: (ctx) => wrap("applications", api.admin.applications(ctx)),
  stalls: (ctx) => wrap("stalls", api.admin.stalls(ctx)),
  stallOrders: (ctx) => wrap("stallOrders", api.admin.stallOrders(ctx)),
  stallInterests: (ctx) => wrap("stallInterests", api.admin.stallInterests(ctx)),
  vendorAppeals: (ctx) => wrap("vendorAppeals", api.admin.vendorAppeals(ctx)),
  users: (ctx) => wrap("users", api.admin.users(ctx, ADMIN_LIST_LIMIT)),
  events: (ctx) => wrap("events", api.admin.events(ctx)),
  payments: (ctx) => wrap("payments", api.admin.payments(ctx, ADMIN_LIST_LIMIT)),
  paymentAnalytics: (ctx, options) => wrap("paymentAnalytics", api.admin.paymentAnalytics(ctx, options.analyticsRange)),
  cms: (ctx) => wrap("cms", api.admin.cms(ctx)),
  notifications: (ctx) => wrap("notifications", api.admin.notifications(ctx)),
  notificationFeed: (ctx) => wrap("notificationFeed", api.admin.notificationFeed(ctx, 50)),
  support: (ctx) => wrap("support", api.admin.support(ctx)),
  permissions: (ctx) => wrap("permissions", api.admin.permissions(ctx)),
  auditLogs: (ctx) => wrap("auditLogs", api.admin.auditLogs(ctx, ADMIN_LIST_LIMIT)),
  settings: (ctx) => wrap("settings", api.admin.settings(ctx)),
};

/** Loads the data a section needs. `failed` lists what could not be loaded, in plain words. */
export async function loadAdminSection(
  slug: string,
  ctx: CallContext,
  options: AdminSectionOptions = {},
): Promise<{ data: AdminSectionData; failed: string[] }> {
  const keys = SECTION_DATA[slug] ?? [];
  const results = await Promise.all(keys.map((key) => LOADERS[key as Exclude<AdminDataKey, "runnersTotal">](ctx, options)));
  let data: AdminSectionData = { ...EMPTY };
  const failed: string[] = [];
  keys.forEach((key, i) => {
    const r = results[i];
    if (r.ok) data = { ...data, ...r.values };
    else failed.push(LABELS[key]);
  });
  return { data, failed };
}
