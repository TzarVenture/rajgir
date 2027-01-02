import type { PublishedEventInfo } from "@/lib/event";
import type { ApiRaceRoute, LatLng } from "@/lib/raceRoute";
/**
 * Rajgir Marathon - Frontend API Client for NestJS Backend Service
 */

/**
 * Server-side calls prefer API_URL (internal address, e.g. http://backend:4000/api/v1).
 * Falls back to NEXT_PUBLIC_API_URL, then localhost.
 */
const BACKEND_URL =
  process.env.API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== "undefined" ? "http://localhost:4000/api/v1" : "http://127.0.0.1:4000/api/v1");

export interface ApiClientResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  /** Machine-readable code from the backend, e.g. EMAIL_NOT_VERIFIED. */
  code?: string;
  statusCode?: number;
}

export type ApiRole =
  | "RUNNER"
  | "VOLUNTEER"
  | "INFLUENCER"
  | "TEAM_CAPTAIN"
  | "CORPORATE_MANAGER"
  | "SCHOOL_COORDINATOR"
  | "SPONSOR"
  | "VENDOR"
  | "TOURISM_PARTNER"
  | "ORGANIZER"
  | "SUPER_ADMIN";

export interface ApiUser {
  id: string;
  firstName: string;
  lastName: string;
  /** Derived by the API from firstName + lastName (not stored). */
  fullName: string;
  email: string;
  phone: string | null;
  role: ApiRole | null;
  status: "PENDING_ONBOARDING" | "PENDING_APPROVAL" | "ACTIVE" | "SUSPENDED";
  emailVerified: boolean;
  mustChangePassword?: boolean;
  /** Profile photo address; null when the person has none. */
  avatarUrl?: string | null;
}

/**
 * Result of a runner registration. With a race: registration number, price and payment follow.
 * Nothing is registered yet: a chosen race comes back as a checkout to pay for. With "choose my
 * race later" (raceLater) only the details are saved, and there is no checkout either.
 */
export interface ApiRunnerRegisterResult {
  success: boolean;
  raceLater?: boolean;
  checkoutId: string | null;
  runnerName: string;
  bibName: string;
  distance: string | null;
  raceTitle: string | null;
  email: string | null;
}

/** registrations/me status of a runner who saved their details but has not chosen a race yet. */
export const RUNNER_AWAITING_RACE = "AWAITING_RACE";

/** The signed-in user's registration, or { registered: false }. */
export type MyRegistration =
  | { registered: false }
  | {
      registered: true;
      role: ApiRole;
      status: string;
      /** Role-specific data, with the account identity (name, email, mobile) merged in by the API. */
      profile: Record<string, unknown>;
      /** Identity, stored only on the user account. */
      user?: { firstName: string; lastName: string; fullName: string; email: string; phone: string | null };
    };

export interface ApiSplit {
  label: string;
  distanceKm: number;
  /** Cumulative chip time. */
  elapsedSeconds: number;
}

export interface ApiRaceResult {
  status: "FINISHED" | "DNF" | "DNS" | "DSQ";
  gunTimeSeconds: number | null;
  netTimeSeconds: number | null;
  overallRank: number | null;
  genderRank: number | null;
  categoryRank: number | null;
  ageCategory: string | null;
  splits: ApiSplit[];
  publishedAt: string;
}

/** What the browser needs to open Razorpay Checkout (POST payments/runner/order). */
export interface ApiPaymentOrder {
  orderId: string;
  amountPaise: number;
  currency: string;
  /** Public key id; the secret never leaves the API. */
  keyId: string;
  checkoutId: string;
  distance: string;
  prefill: { name: string; email: string; contact: string };
}

/** A race chosen but not paid for. It is not a registration until the payment is confirmed. */
export interface ApiRunnerCheckout {
  checkoutId: string;
  distance: string;
  raceTitle: string;
  baseFee: number;
  selectedAddons: { id: string; title: string; price: number }[];
  discountAmount: number;
  couponCode: string | null;
  netAmount: number;
  /** Set once it has been paid. */
  registrationNumber: string | null;
}

export interface ApiVendorStallOrder {
  orderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  stallId: string;
  stallNumber: string;
  /** Until when the stall is held for this vendor's checkout (ISO). */
  holdExpiresAt?: string;
  prefill: { name: string; email: string; contact: string };
}

/** CONFIRMED: stall booked. REFUND_DUE: money captured but the stall could not be given (it will be refunded). */
export interface ApiVendorStallVerifyResult {
  status: "CONFIRMED" | "REFUND_DUE";
  stallNumber: string;
  expoZone: string;
  message: string | null;
}

export interface ApiStallVendorSummary {
  id: string;
  businessName: string;
  stallCategory: string;
  categoryOther?: string | null;
  user?: { firstName: string; lastName: string; email: string; phone: string | null };
}

export interface ApiRaceCategorySummary {
  id: string;
  distance: string;
  title: string;
}

export interface ApiStallInterestProductSnapshot {
  id: string;
  name: string;
  kind: string;
  priceMin: number | null;
  priceMax: number | null;
}

export interface ApiStallInterest {
  id: string;
  stallId: string;
  vendorId: string;
  status: "PENDING" | "APPROVED" | "CONFIRMED" | "REJECTED" | "WITHDRAWN" | "SOLD_TO_OTHER" | "EXPIRED" | "CANCELLED" | string;
  productIds: string[];
  productSnapshot: ApiStallInterestProductSnapshot[];
  vendorNote: string | null;
  adminNote: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  paymentExpiresAt: string | null;
  decidedAt: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  totalFee?: number;
  gstAmount?: number;
  stall?: {
    id: string;
    stallNumber: string;
    expoZone: string;
    stallSize: string;
    fee: number;
    powerFee: number | null;
    gstNote?: string | null;
    moveInSlot?: string | null;
    status: string;
    vendorId?: string | null;
    raceCategory?: ApiRaceCategorySummary | null;
  };
  vendor?: {
    id: string;
    businessName: string;
    stallCategory: string;
    categoryOther: string | null;
    status: string;
    fssaiNumber: string | null;
    complianceVerifiedAt: string | null;
    electricPowerRequired: boolean;
    maxStallLimit: number;
    user: { firstName: string; lastName: string; email: string; phone: string | null };
    documentRequests?: Array<{ id: string; title: string; status: string }>;
  };
  otherAppliedStalls?: Array<{ stallId: string; stallNumber: string; status: string }>;
  ownedStallNumbers?: string[];
}

export interface ApiVendorStallAppeal {
  id: string;
  vendorId: string;
  requestedLimit: number;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | string;
  adminNote: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  createdAt: string;
  vendor?: {
    id: string;
    businessName: string;
    stallCategory: string;
    maxStallLimit: number;
    user: { firstName: string; lastName: string; email: string; phone: string | null };
  };
}

export interface ApiVendorDocumentRequest {
  id: string;
  vendorId?: string;
  title: string;
  description: string | null;
  status: "REQUESTED" | "UPLOADED" | "VERIFIED" | "REJECTED" | string;
  docType: string | null;
  docFilename: string | null;
  uploadedAt: string | null;
  adminNote: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export interface ApiExpoStall {
  id: string;
  stallNumber: string;
  expoZone: string;
  stallSize: string;
  allowedCategory: string | null;
  raceCategoryId?: string | null;
  raceCategory?: ApiRaceCategorySummary | null;
  fee: number;
  gstNote?: string | null;
  moveInSlot: string | null;
  notes: string | null;
  mapsLink?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  status: "AVAILABLE" | "ALLOCATED" | "DISABLED" | string;
  vendorId: string | null;
  allocatedAt: string | null;
  heldByVendorId?: string | null;
  heldUntil?: string | null;
  /** CHECKOUT, REVIEW (reserved while the vendor's products are reviewed) or PAY (approved, waiting for payment). */
  holdKind?: string | null;
  /** Electricity add-on in ₹ for vendors who need power; null = no power point at this stall. */
  powerFee?: number | null;
  updatedAt?: string;
  /** Admin list: a vendor is in Razorpay checkout for this stall right now. */
  inCheckout?: boolean;
  /** Admin list: why the stall is held right now, and by whom. */
  holdState?: string | null;
  heldBy?: { id: string; businessName: string; productsStatus: string } | null;
  pendingInterestCount?: number;
  hasApprovedInterest?: boolean;
  /** Vendor marketplace: whether the stall has a power point, and what this vendor would pay in total. */
  powerAvailable?: boolean;
  total?: number;
  gstAmount?: number;
  /** Vendor marketplace: this vendor's category may buy it. */
  eligible?: boolean;
  matchesRequestedSize?: boolean;
  heldByMe?: boolean;
  ownedByMe?: boolean;
  myInterest?: {
    id: string;
    status: string;
    paymentExpiresAt: string | null;
    adminNote: string | null;
    vendorNote: string | null;
    productSnapshot: ApiStallInterestProductSnapshot[];
    createdAt: string;
  } | null;
  vendor?: ApiStallVendorSummary | null;
}

export interface ApiVendorStallsResponse {
  vendorStatus: string;
  accountStatus?: string;
  vendor?: {
    businessName: string;
    stallCategory: string;
    categoryOther: string | null;
    stallSize: string;
    isFood: boolean;
    fssaiNumber: string | null;
    hasFssaiDocument: boolean;
    complianceVerifiedAt: string | null;
    electricPowerRequired?: boolean;
    productsStatus?: string;
    maxStallLimit?: number;
    usedSlots?: number;
    ownedStalls?: number;
    activeInterestCount?: number;
  };
  allocatedStall: ApiExpoStall | null;
  allocatedStalls?: ApiExpoStall[];
  products?: Array<{ id: string; name: string; kind: string; priceMin: number | null; priceMax: number | null; status: string }>;
  availableStalls: ApiExpoStall[];
}

/** A vendor's own stall payment / receipt (GET partners/vendor/orders). */
export interface ApiVendorStallReceipt {
  id: string;
  receipt: string;
  stallNumber: string | null;
  expoZone: string | null;
  stallSize: string | null;
  amount: number;
  /** The electricity share of amount (₹). */
  powerFee?: number;
  gstAmount: number;
  currency: string;
  status: "PAID" | "REFUND_DUE" | "REFUNDED" | string;
  providerOrderId: string;
  providerPaymentId: string | null;
  method: string | null;
  paidAt: string | null;
  failureReason: string | null;
  refundedAt: string | null;
  refundReference: string | null;
  createdAt: string;
}

/** One item a vendor will sell; the organisers approve or reject each item. */
export interface ApiVendorProduct {
  id: string;
  vendorId: string;
  name: string;
  description: string;
  kind: string;
  priceMin: number | null;
  priceMax: number | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | string;
  reviewNote: string | null;
  isLocked?: boolean;
  lockedStallNumbers?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ApiVendorProductInput {
  name: string;
  description: string;
  kind: string;
  priceMin?: number | null;
  priceMax?: number | null;
}

export interface ApiVendorHeldStall {
  id: string;
  stallNumber: string;
  expoZone: string;
  fee: number;
  powerFee: number | null;
  holdKind: string | null;
  heldUntil: string | null;
}

/** GET partners/vendor/products */
export interface ApiVendorProducts {
  vendorStatus: string;
  /** DRAFT, SUBMITTED, APPROVED, CHANGES_REQUESTED, REJECTED */
  status: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  version: string;
  canPay: boolean;
  needsFssai: boolean;
  maxProducts: number;
  products: ApiVendorProduct[];
  heldStall: ApiVendorHeldStall | null;
  allocatedStall: { id: string; stallNumber: string; expoZone: string } | null;
  unreadMessages: number;
}

export interface ApiVendorMessage {
  id: string;
  authorRole: "VENDOR" | "STAFF" | "SYSTEM" | string;
  authorName: string | null;
  body: string;
  internal?: boolean;
  createdAt: string;
}

/** GET admin/vendors/:id */
export interface ApiAdminVendorDetail {
  vendor: Record<string, unknown> & {
    id: string;
    userId: string;
    businessName: string;
    stallCategory: string;
    categoryOther: string | null;
    stallSize: string;
    fssaiNumber: string | null;
    electricPowerRequired: boolean;
    status: string;
    accountStatus: string;
    hasFssaiDocument: boolean;
    complianceVerifiedAt: string | null;
    productsStatus: string;
    productsSubmittedAt: string | null;
    productsReviewedAt: string | null;
    productsReviewedBy: string | null;
    productsReviewNote: string | null;
    productsVersion: string;
    submittedAt: string;
    user: { firstName: string; lastName: string; email: string; phone: string | null; status: string };
    maxStallLimit?: number;
    expoStall: ApiExpoStall | null;
    expoStalls?: ApiExpoStall[];
    products: ApiVendorProduct[];
    messages: ApiVendorMessage[];
    stallInterests?: ApiStallInterest[];
    stallAppeals?: ApiVendorStallAppeal[];
    documentRequests?: ApiVendorDocumentRequest[];
  };
  heldStall: ApiExpoStall | null;
  orders: Array<ApiAdminStallOrder & { powerFee: number }>;
  unreadBeforeOpen: number;
}

/** Admin view of a stall payment (GET admin/stall-orders). */
export interface ApiAdminStallOrder {
  id: string;
  receipt: string;
  stallId: string | null;
  vendorId: string | null;
  stallNumber: string | null;
  businessName: string | null;
  payerEmail: string | null;
  amountPaise: number;
  amount: number;
  gstAmount: number;
  currency: string;
  status: string;
  providerOrderId: string;
  providerPaymentId: string | null;
  method: string | null;
  paidAt: string | null;
  failureReason: string | null;
  refundedAt: string | null;
  refundReference: string | null;
  refundNote: string | null;
  createdAt: string;
  stall: { id: string; stallNumber: string; expoZone: string } | null;
  vendor: ApiStallVendorSummary | null;
}

/** The signed-in runner's full registration (GET runners/me). */
export interface ApiRunnerRegistration {
  id: string;
  registrationNumber: string;
  distance: string;
  managedByOrg?: boolean;
  raceTitle: string;
  /** The runner's race category from the race_categories table (start time, cut-off, timing). */
  raceCategory?: ApiRunnerRaceCategory;
  baseFee: number;
  firstName: string;
  lastName: string;
  fullName?: string;
  /** Profile photo address; null or missing means show initials. */
  avatarUrl?: string | null;
  email: string;
  phone: string;
  dateOfBirth: string;
  ageOnRaceDay: number;
  gender: string;
  bibName: string;
  bloodGroup: string;
  tshirtSize: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  medicalNotes: string | null;
  city: string;
  state: string;
  pincode: string;
  country: string | null;
  runningClub: string | null;
  selectedAddons: { id: string; title: string; price: number }[] | null;
  grossAmount: number;
  discountAmount: number | null;
  netAmount: number;
  couponCode: string | null;
  paymentStatus: string | null;
  qrCodeToken: string | null;
  waiverAgreed: boolean;
  createdAt: string;
  updatedAt: string;
  estimatedFinishTime: string | null;
  bibNumber: string | null;
  kitCollectedAt: string | null;
  kitCollectedBy: string | null;
  medicalUpdatedAt: string | null;
  result: ApiRaceResult | null;
  registrations?: ApiRunnerRegistration[];
}

export interface ApiVolunteer {
  id: string;
  fullName: string;
  /** Profile photo address; null or missing means show initials. */
  avatarUrl?: string | null;
  email: string;
  phone: string;
  tShirtSize: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  availability: string[] | null;
  rolePreference: string;
  languagesSpoken: string | null;
  dietaryRestrictions: string | null;
  medicalCertification: boolean | null;
  status: string | null;
  submittedAt: string;
  assignedRole: string | null;
  assignedStation: string | null;
  assignedSector: string | null;
  supervisorName: string | null;
  supervisorPhone: string | null;
  shiftStart: string | null;
  shiftEnd: string | null;
  dutyStatus: "OFF_DUTY" | "ON_DUTY" | "ON_BREAK";
  dutyStatusAt: string | null;
  checklist: Record<string, string> | null;
  /** Latest rejection, and the reason the organisers gave (shown to the volunteer). */
  rejectedAt?: string | null;
  rejectionNote?: string | null;
  /** Re-appeals after a rejection: how many, when the latest was sent, and why. */
  reappealCount?: number;
  reappealedAt?: string | null;
  reappealReason?: string | null;
  /** The volunteer left on their own (status "withdrawn"). */
  withdrawnAt?: string | null;
  withdrawReason?: string | null;
  /** Version stamp sent back with staff decisions and edits. */
  updatedAt?: string;
}

export interface ApiAttendance {
  id: string;
  checkInAt: string;
  checkOutAt: string | null;
  station: string | null;
  shiftId?: string | null;
  /** Metres from the station at check-in, when both locations are known. */
  distanceM?: number | null;
  /** Staff email when the volunteer desk checked them in / out or corrected the times. */
  recordedBy?: string | null;
  note?: string | null;
  updatedAt?: string;
}

export type ApiVolunteerShiftStatus = "ASSIGNED" | "CONFIRMED" | "DECLINED" | "CANCELLED" | "NO_SHOW";

export interface ApiVolunteerShift {
  id: string;
  volunteerId: string;
  stationId: string;
  raceCategoryId: string | null;
  role: string;
  startsAt: string;
  endsAt: string;
  status: ApiVolunteerShiftStatus;
  supervisorName: string | null;
  supervisorPhone: string | null;
  instructions: string | null;
  statusReason: string | null;
  respondedAt: string | null;
  createdAt: string;
  updatedAt: string;
  station: { id: string; name: string; role: string; sector: string | null; kmMark: number | null; mapsLink?: string | null; latitude: number | null; longitude: number | null; notes: string | null; isActive: boolean };
  raceCategory: { id: string; distance: string; title: string; startTime: string } | null;
}

export interface ApiVolunteerMessage {
  id: string;
  volunteerId: string;
  authorRole: "VOLUNTEER" | "STAFF" | "SYSTEM";
  authorName: string | null;
  body: string;
  topic: string;
  refId: string | null;
  /** Staff-only note (only in the admin view). */
  internal?: boolean;
  createdAt: string;
}

export interface ApiRaceOption {
  id: string;
  distance: string;
  title: string;
  startTime: string;
  isActive: boolean;
}

export interface ApiVolunteerSupervisor {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  sector: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { stations: number; shifts: number };
}

export interface ApiVolunteerSupervisorInput {
  name: string;
  phone: string;
  email?: string;
  sector?: string;
  notes?: string;
  isActive?: boolean;
}

export interface ApiVolunteerShiftTemplate {
  id: string;
  name: string;
  shiftDate: string | null;
  startTime: string;
  endTime: string;
  defaultRole: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { shifts: number };
}

export interface ApiVolunteerShiftTemplateInput {
  name: string;
  shiftDate?: string | null;
  startTime: string;
  endTime: string;
  defaultRole?: string | null;
  notes?: string | null;
  isActive?: boolean;
}

export interface ApiVolunteerTask {
  id: string;
  title: string;
  description: string | null;
  priority: "LOW" | "MEDIUM" | "HIGH" | string;
  status: "PENDING" | "DONE" | "CANCELLED" | string;
  dueAt: string | null;
  volunteerId: string | null;
  stationId: string | null;
  shiftId: string | null;
  completedAt: string | null;
  completedByRole: "VOLUNTEER" | "ADMIN" | string | null;
  completedByEmail: string | null;
  completionNote: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  volunteer?: { id: string; fullName: string; email?: string; phone?: string | null } | null;
  station?: { id: string; name: string; sector: string | null } | null;
  shift?: { id: string; startsAt: string; endsAt: string; role: string } | null;
  /** Admin list: who the task is for and who has done it (each volunteer ticks it for themselves). */
  assignees?: ApiVolunteerTaskAssignee[];
  doneCount?: number;
  assigneeCount?: number;
  /** Volunteer list: closed by staff for everyone (the volunteer cannot untick it). */
  closedByStaff?: boolean;
}

export interface ApiVolunteerTaskInput {
  title: string;
  description?: string | null;
  priority?: "LOW" | "MEDIUM" | "HIGH" | string;
  dueAt?: string | null;
  volunteerId?: string | null;
  stationId?: string | null;
  shiftId?: string | null;
}

export interface ApiVolunteerStation {
  id: string;
  name: string;
  role: string;
  sector: string | null;
  kmMark: number | null;
  raceCategoryId?: string | null;
  raceCategory?: { id: string; distance: string; title: string } | null;
  mapsLink?: string | null;
  latitude: number | null;
  longitude: number | null;
  checkInRadiusM?: number;
  defaultSupervisorId?: string | null;
  defaultSupervisor?: { id: string; name: string; phone: string } | null;
  capacity: number;
  notes: string | null;
  isActive: boolean;
  updatedAt: string;
  /** Upcoming or current places held (assigned + confirmed), and confirmed only. */
  assigned: number;
  confirmed: number;
  byRace: { race: string; count: number }[];
  bySlot?: { slot: string; count: number }[];
}

export interface ApiVolunteerStationInput {
  name: string;
  role: string;
  sector?: string;
  kmMark?: number | null;
  raceCategoryId?: string | null;
  mapsLink?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  checkInRadiusM?: number;
  defaultSupervisorId?: string | null;
  capacity: number;
  notes?: string;
  isActive?: boolean;
}

export interface ApiVolunteerShiftInput {
  stationId: string;
  raceCategoryId?: string | null;
  shiftTemplateId?: string | null;
  supervisorId?: string | null;
  role?: string;
  startsAt: string;
  endsAt: string;
  supervisorName?: string;
  supervisorPhone?: string;
  instructions?: string;
  allowOverCapacity?: boolean;
}

export interface ApiAdminVolunteerRow extends ApiVolunteer {
  upcomingShifts: number;
  unconfirmedShifts: number;
  nextShift: ApiVolunteerShift | null;
  unreadMessages: number;
}

export interface ApiAdminVolunteerList {
  total: number;
  count: number;
  limit: number;
  offset: number;
  /** pending / approved / rejected / withdrawn, plus unassigned, unconfirmed and onDuty. */
  counts: Record<string, number>;
  volunteers: ApiAdminVolunteerRow[];
}

export interface ApiAdminVolunteerDetail {
  volunteer: ApiVolunteer & {
    accountStatus: string;
    staffLastReadAt?: string | null;
    shifts: ApiVolunteerShift[];
    attendance: ApiAttendance[];
    messages: ApiVolunteerMessage[];
    incidents: ApiIncident[];
  };
  unreadBeforeOpen: number;
  hoursServed: number;
  options: { stations: { id: string; name: string; role: string; sector: string | null; capacity: number }[]; races: ApiRaceOption[] };
}

export type ApiRosterState = "NOT_STARTED" | "ON_DUTY" | "ON_BREAK" | "DONE" | "LATE" | "NO_SHOW" | "UNCONFIRMED";

export interface ApiVolunteerRoster {
  day: string;
  summary: { expected: number; onDuty: number; onBreak: number; done: number; late: number; noShow: number; unconfirmed: number; notStarted: number };
  rows: {
    shift: ApiVolunteerShift;
    volunteer: { id: string; fullName: string; email: string; phone: string; avatarUrl?: string | null; dutyStatus: string; dutyStatusAt: string | null };
    attendance: ApiAttendance | null;
    state: ApiRosterState;
  }[];
  options: { stations: { id: string; name: string; capacity: number; isActive: boolean }[]; races: ApiRaceOption[] };
}

export interface ApiVolunteerSelfEdit {
  tShirtSize?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  availability?: string[];
  rolePreference?: string;
  languagesSpoken?: string;
  dietaryRestrictions?: string;
  medicalCertification?: boolean;
}

export interface ApiIncident {
  id: string;
  type: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  isSos: boolean;
  location: string;
  runnerBib: string | null;
  description: string;
  status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED";
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
  volunteerId: string | null;
  /** Version stamp; race control decisions send it back. */
  updatedAt?: string;
  handledBy?: string | null;
}

export interface ApiVolunteerDashboard {
  volunteer: ApiVolunteer;
  attendance: ApiAttendance[];
  incidents: ApiIncident[];
  checkInOpen: boolean;
  /** Every shift the volunteer desk gave them (older API: missing). */
  shifts?: ApiVolunteerShift[];
  unreadMessages?: number;
  /** Signed code for the badge QR (null until the organisers set VOLUNTEER_BADGE_SECRET, or before approval). */
  badgeCode?: string | null;
}

// ---------------------------------------------------------------- volunteer attendance register

export type ApiAttendanceState = "UPCOMING" | "NOT_ARRIVED" | "ON_DUTY" | "NO_CHECKOUT" | "COMPLETED" | "MISSED";
export type ApiAttendanceFilter = "all" | "present" | "late" | "absent" | "no_checkout" | "on_duty" | "upcoming";

export interface ApiAttendanceRecord {
  id: string;
  volunteerId: string;
  shiftId: string | null;
  station: string | null;
  checkInAt: string;
  checkOutAt: string | null;
  method: "GPS" | "MANUAL" | string;
  autoCheckedOut: boolean;
  distanceM: number | null;
  accuracyM: number | null;
  recordedBy: string | null;
  note: string | null;
  updatedAt: string;
}

export interface ApiAttendancePerson {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  role: string | null;
}

/** One register line: a shift and its check-ins, or a check-in made without a shift. */
export interface ApiAttendanceRow {
  key: string;
  kind: "SHIFT" | "UNSCHEDULED";
  day: string;
  shiftId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  station: string;
  stationDeleted: boolean;
  role: string | null;
  shiftStatus: string | null;
  volunteer: ApiAttendancePerson;
  attendance: ApiAttendanceRecord[];
  checkInAt: string | null;
  checkOutAt: string | null;
  hours: number;
  state: ApiAttendanceState;
  late: boolean;
  autoCheckedOut: boolean;
  method: string | null;
  pendingRequest: boolean;
}

export interface ApiAttendanceSummary {
  volunteers: number;
  scheduled: number;
  present: number;
  late: number;
  absent: number;
  onDuty: number;
  noCheckout: number;
  autoCheckedOut: number;
  upcoming: number;
  hours: number;
}

export interface ApiAttendanceVolunteerLine {
  volunteer: ApiAttendancePerson;
  shifts: number;
  present: number;
  late: number;
  absent: number;
  noCheckout: number;
  hours: number;
  lastCheckInAt: string | null;
}

export interface ApiAttendanceRegister {
  from: string;
  to: string;
  status: ApiAttendanceFilter;
  view: "records" | "volunteers";
  page: number;
  pageSize: number;
  total: number;
  summary: ApiAttendanceSummary;
  stations: { id: string; name: string }[];
  pendingRequests: number;
  rows: ApiAttendanceRow[];
  volunteers: ApiAttendanceVolunteerLine[];
}

export interface ApiAttendanceExport {
  from: string;
  to: string;
  view: "records" | "volunteers";
  truncated: boolean;
  rows: ApiAttendanceRow[];
  volunteers: ApiAttendanceVolunteerLine[];
}

export interface ApiAttendanceRequest {
  id: string;
  volunteerId: string;
  shiftId: string | null;
  attendanceId: string | null;
  kind: "MISSED_CHECK_IN" | "MISSED_CHECK_OUT" | "WRONG_TIME" | string;
  station: string | null;
  requestedCheckIn: string;
  requestedCheckOut: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  volunteer?: { id: string; fullName: string; phone: string | null; email: string | null };
  shift?: { id: string; startsAt: string; endsAt: string; role: string; station: { name: string } } | null;
  attendance?: { id: string; checkInAt: string; checkOutAt: string | null; autoCheckedOut: boolean } | null;
}

export interface ApiAttendanceCalendar {
  month: string;
  today: string;
  volunteer: ApiAttendancePerson & { status: string | null };
  rows: ApiAttendanceRow[];
  summary: ApiAttendanceSummary;
  totalHours: number;
  requests: ApiAttendanceRequest[];
}

export interface ApiAttendanceQuery {
  from?: string;
  to?: string;
  stationId?: string;
  volunteerId?: string;
  status?: ApiAttendanceFilter;
  q?: string;
  view?: "records" | "volunteers";
  page?: number;
}

export type ApiBadgeCheck =
  | { valid: false; reason: string }
  | {
      valid: true;
      approved: boolean;
      volunteer: { id: string; fullName: string; phone: string | null; role: string | null; status: string | null; dutyStatus: string; avatarKey: string | null };
      shift: { id: string; station: string; role: string; startsAt: string; endsAt: string } | null;
      nextShift: { id: string; station: string; role: string; startsAt: string; endsAt: string } | null;
      openAttendance: { id: string; checkInAt: string; station: string | null } | null;
    };

export interface ApiVolunteerTaskAssignee {
  volunteerId: string;
  fullName: string;
  phone: string | null;
  done: boolean;
  completedAt: string | null;
  completedByRole: string | null;
  note: string | null;
}

// ---------- Influencers and referral links ----------

export type ApiSocialPlatform = "INSTAGRAM" | "YOUTUBE" | "FACEBOOK" | "X" | "STRAVA" | "WEBSITE";
export type ApiInfluencerStatus = "pending" | "approved" | "rejected" | "suspended" | "removed";
export type ApiReferralAccess = "none" | "requested" | "enabled" | "disabled";

export interface ApiSocialAccount {
  id: string;
  platform: ApiSocialPlatform;
  handle: string;
  url: string;
  displayName: string | null;
  followers: number | null;
  avgReach: number | null;
  totalViews: number | null;
  videoCount: number | null;
  /** Where the follower number came from. */
  source: "auto" | "influencer" | "admin";
  isPrimary: boolean;
  /** Set when staff opened the profile and confirmed it. */
  checkedAt: string | null;
  fetchedAt: string | null;
  fetchError: string | null;
  /** Staff only: other influencers with the same profile. */
  alsoClaimedBy?: string[];
}

export interface ApiSocialAccountInput {
  platform: ApiSocialPlatform;
  /** Link or username. */
  profile: string;
  followers?: number | null;
  avgReach?: number | null;
  isPrimary?: boolean;
}

export interface ApiInfluencerProfileInput {
  stageName: string;
  city: string;
  country: string;
  bio: string;
  languages: string;
  targetNiche: string;
  collaborationDeliverables: string;
}

interface ApiInfluencerBase {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  avatarUrl?: string | null;
  stageName: string | null;
  city: string | null;
  country: string | null;
  bio: string | null;
  languages: string | null;
  targetNiche: string;
  collaborationDeliverables: string;
  status: ApiInfluencerStatus | null;
  /** Why staff rejected or suspended the profile. */
  statusReason: string | null;
  referralStatus: ApiReferralAccess;
  referralNote: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  socialAccounts: ApiSocialAccount[];
}

export interface ApiInfluencerMe extends ApiInfluencerBase {
  youtubeAuto: boolean;
}

export interface ApiReferralTotals {
  clicks: number;
  visitors: number;
  signups: number;
  paid: number;
}

export interface ApiReferralLink extends ApiReferralTotals {
  id: string;
  code: string;
  label: string;
  destination: string;
  isActive: boolean;
  createdAt: string;
}

export interface ApiReferralOverview {
  links: ApiReferralLink[];
  totals: ApiReferralTotals;
  /** The last 30 days, oldest first. */
  daily: { date: string; clicks: number; signups: number }[];
}

export interface ApiMyReferrals extends ApiReferralOverview {
  access: ApiReferralAccess;
  maxLinks: number;
}

export interface ApiReferralLinkInput {
  label: string;
  code?: string;
  destination?: string;
}

export interface ApiReferralLinkUpdate {
  label?: string;
  destination?: string;
  isActive?: boolean;
}

/** For the influencer, accountNumber and pan arrive masked; staff get them in full. */
export interface ApiPayoutDetails {
  accountHolder: string;
  upiId: string | null;
  accountNumber: string | null;
  ifsc: string | null;
  bankName: string | null;
  pan: string;
  updatedAt: string;
}

/** Left out = keep the saved value, empty = clear it. */
export type ApiPayoutDetailsInput = Partial<Record<Exclude<keyof ApiPayoutDetails, "updatedAt">, string>>;

export interface ApiInfluencerPayment {
  id: string;
  /** Rupees. */
  amount: number;
  /** YYYY-MM-DD */
  paidOn: string;
  method: "UPI" | "BANK";
  reference: string;
  note: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
}

export interface ApiMyInfluencerPayments {
  /** Without cancelled payments. */
  total: number;
  payments: ApiInfluencerPayment[];
}

export interface ApiRecordPaymentInput {
  amount: number;
  paidOn: string;
  method: "UPI" | "BANK";
  reference: string;
  note?: string;
}

export interface ApiAdminInfluencer extends ApiInfluencerBase {
  adminNotes: string | null;
  maxReferralLinks: number;
  clicks: number;
  signups: number;
}

export interface ApiAdminInfluencerDetail extends Omit<ApiAdminInfluencer, "clicks" | "signups"> {
  referrals: ApiReferralOverview;
  payout: { details: ApiPayoutDetails | null; total: number; payments: (ApiInfluencerPayment & { recordedBy: string })[] };
  youtubeAuto: boolean;
}

export interface ApiReferralSignup {
  userId: string;
  name: string;
  email: string;
  role: string | null;
  code: string;
  label: string;
  /** Confirmed race registrations. */
  paid: number;
  createdAt: string;
}

export type ApiInfluencerDecision = "approve" | "reject" | "suspend" | "restore";

export interface ApiSession {
  accessToken: string;
  refreshToken: string;
  /** Unix seconds. */
  expiresAt: number;
}

/** Options for calls made on behalf of a signed-in user / visitor. */
export interface CallContext {
  /** Session access token, sent as Authorization: Bearer. */
  token?: string;
  /** Real visitor IP so the backend can rate-limit per person, not per Next.js server. */
  clientIp?: string;
}

/**
 * Shared secret proving to the API that a call comes from this Next.js server, so it may vouch for
 * the visitor's IP (rate limits per visitor). Server-only: never NEXT_PUBLIC_, never in the browser.
 */
function internalSecret(): string | undefined {
  return typeof window === "undefined" ? process.env.INTERNAL_API_SECRET || undefined : undefined;
}

function contextHeaders(ctx?: CallContext): Record<string, string> {
  const headers: Record<string, string> = {};
  if (ctx?.token) headers.Authorization = `Bearer ${ctx.token}`;
  if (ctx?.clientIp) {
    headers["x-forwarded-for"] = ctx.clientIp;
    const secret = internalSecret();
    if (secret) {
      headers["x-internal-secret"] = secret;
      headers["x-client-ip"] = ctx.clientIp;
    }
  }
  return headers;
}

/** No API call may hang a page render or a server action indefinitely. */
const REQUEST_TIMEOUT_MS = 15_000;

/** statusCode is undefined when the API could not be reached at all (network error / timeout). */
export const NETWORK_ERROR_MESSAGE = "We could not reach the server. Please try again in a moment.";

function post<T>(endpoint: string, body: unknown, ctx?: CallContext) {
  return send<T>("POST", endpoint, body, ctx);
}

function send<T>(method: "POST" | "PATCH" | "PUT", endpoint: string, body: unknown, ctx?: CallContext) {
  return request<T>(endpoint, {
    method,
    headers: contextHeaders(ctx),
    body: JSON.stringify(body ?? {}),
    cache: "no-store",
  });
}

function get<T>(endpoint: string, ctx: CallContext) {
  return request<T>(endpoint, { headers: contextHeaders(ctx), cache: "no-store" });
}

/** Public, cacheable read: up to 60 s old, refreshed at once when staff change content (CONTENT_CACHE_TAG). */
function publicGet<T>(endpoint: string) {
  return request<T>(endpoint, { next: { revalidate: 60, tags: [CONTENT_CACHE_TAG] } });
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<ApiClientResponse<T>> {
  try {
    const url = `${BACKEND_URL.replace(/\/$/, "")}/${endpoint.replace(/^\//, "")}`;

    // A FormData body sets its own multipart Content-Type (with the boundary); everything else is JSON.
    const isForm = typeof FormData !== "undefined" && options.body instanceof FormData;
    const headers: Record<string, string> = {
      ...(isForm ? {} : { "Content-Type": "application/json" }),
      ...(options.headers as Record<string, string>),
    };

    const res = await fetch(url, {
      ...options,
      headers,
      signal: options.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const body = await res.json().catch(() => null);

    if (!res.ok) {
      const message =
        (Array.isArray(body?.message) ? body?.message.join(", ") : body?.message) ||
        body?.error ||
        `Request failed with status ${res.status}`;
      return {
        success: false,
        error: message,
        code: typeof body?.code === "string" ? body.code : undefined,
        statusCode: res.status,
      };
    }

    return { success: true, data: body as T, statusCode: res.status };
  } catch (err: unknown) {
    console.error(`API ${endpoint} unreachable:`, err instanceof Error ? err.message : err);
    return { success: false, error: NETWORK_ERROR_MESSAGE, code: "NETWORK_ERROR" };
  }
}

/**
 * Raw GET for a file the API streams (e.g. a vendor's FSSAI certificate for staff). Returns the upstream Response so a
 * route handler can pass the bytes through, or null when the API cannot be reached.
 */
export async function fetchApiFile(endpoint: string, ctx: CallContext): Promise<Response | null> {
  try {
    const url = `${BACKEND_URL.replace(/\/$/, "")}/${endpoint.replace(/^\//, "")}`;
    return await fetch(url, { headers: contextHeaders(ctx), cache: "no-store", signal: AbortSignal.timeout(30_000) });
  } catch (err: unknown) {
    console.error(`API file ${endpoint} unreachable:`, err instanceof Error ? err.message : err);
    return null;
  }
}

export interface ApiFeedAuthor {
  id: string;
  name: string;
  stageName: string | null;
  role: ApiRole | null;
  avatarUrl: string | null;
}

export interface ApiFeedMedia {
  id: string;
  kind: "IMAGE" | "VIDEO";
  url: string;
  width: number | null;
  height: number | null;
}

export interface ApiFeedPost {
  id: string;
  body: string;
  author: ApiFeedAuthor;
  media: ApiFeedMedia[];
  video: { embedUrl: string | null; thumbnailUrl: string | null } | null;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  liked: boolean;
  saved: boolean;
  canEdit: boolean;
  canDelete: boolean;
  createdAt: string;
  editedAt: string | null;
}

export interface ApiFeedPage {
  posts: ApiFeedPost[];
  nextCursor: string | null;
}

export interface ApiFeedComment {
  id: string;
  parentId: string | null;
  body: string;
  author: ApiFeedAuthor;
  replyCount: number;
  canDelete: boolean;
  createdAt: string;
}

export interface ApiFeedCommentPage {
  comments: ApiFeedComment[];
  nextCursor: string | null;
}

export type ApiFeedFilter = "saved" | "mine";
export type ApiFeedReportReason = "spam" | "harassment" | "misleading" | "inappropriate" | "other";
export type ApiFeedReportStatus = "PENDING" | "REMOVED" | "DISMISSED";

export interface ApiFeedReport {
  id: string;
  reason: ApiFeedReportReason;
  details: string | null;
  status: ApiFeedReportStatus;
  reporter: string;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  post: {
    id: string;
    body: string;
    status: "VISIBLE" | "REMOVED";
    author: ApiFeedAuthor;
    media: { id: string; kind: "IMAGE" | "VIDEO"; url: string }[];
    hasVideoLink: boolean;
    reportCount: number;
  };
}

export interface ApiFeedReportList {
  total: number;
  pending: number;
  page: number;
  totalPages: number;
  reports: ApiFeedReport[];
}

const cursorQuery = (cursor?: string) => (cursor ? `?cursor=${encodeURIComponent(cursor)}` : "");

/** REQUESTED: I asked them. INCOMING: they asked me. CONNECTED: we see each other's statuses. */
export type ApiConnectionState = "NONE" | "REQUESTED" | "INCOMING" | "CONNECTED";

export interface ApiConnection {
  connection: ApiConnectionState;
}

export interface ApiRunnerRef {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface ApiRunnerCard extends ApiRunnerRef, ApiConnection {
  sharedCommunities: string[];
}

export type ApiConnectionList = "connections" | "requests" | "sent";

export interface ApiConnectionPage {
  people: ApiRunnerCard[];
  nextCursor: string | null;
}

export interface ApiConnectionSummary {
  connections: number;
  requests: number;
  sent: number;
}

export type ApiStatusBackground = "red" | "gold" | "green" | "blue" | "purple" | "ink";

/** A runner's 24-hour status. */
export interface ApiStatus {
  id: string;
  kind: "TEXT" | "IMAGE" | "VIDEO";
  body: string;
  background: ApiStatusBackground;
  /** Short-lived signed link; null for text, or when the file cannot be reached. */
  mediaUrl: string | null;
  width: number | null;
  height: number | null;
  createdAt: string;
  expiresAt: string;
  editedAt: string | null;
  seen: boolean;
  /** Only on my own statuses. */
  viewCount: number | null;
}

export interface ApiStatusPerson {
  person: ApiRunnerRef;
  hasUnseen: boolean;
  latestAt: string;
  /** Oldest first. */
  statuses: ApiStatus[];
}

export interface ApiStatusFeed {
  mine: ApiStatus[];
  people: ApiStatusPerson[];
}

export interface ApiStatusViewers {
  total: number;
  viewers: Array<ApiRunnerRef & { seenAt: string }>;
}

export interface ApiStatusReport extends Omit<ApiFeedReport, "post"> {
  post: {
    id: string;
    kind: ApiStatus["kind"];
    body: string;
    state: "VISIBLE" | "DELETED" | "REMOVED";
    expiresAt: string;
    author: { id: string; name: string };
    mediaUrl: string | null;
    reportCount: number;
  };
}

export interface ApiStatusReportList extends Omit<ApiFeedReportList, "reports"> {
  reports: ApiStatusReport[];
}

const remove = <T>(endpoint: string, ctx: CallContext) => request<T>(endpoint, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" });
const put = <T>(endpoint: string, ctx: CallContext) => request<T>(endpoint, { method: "PUT", headers: contextHeaders(ctx), cache: "no-store" });

export type ApiBibStatus = "AVAILABLE" | "ASSIGNED" | "ISSUED" | "LOST" | "DAMAGED" | "VOID";

export interface ApiBib {
  id: string;
  bibNumber: string;
  rfidTag: string | null;
  status: ApiBibStatus;
  registrationId: string | null;
  raceCategoryId: string | null;
  assignedAt: string | null;
  issuedAt: string | null;
  issuedBy: string | null;
  voidedAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  registration: {
    id: string;
    registrationNumber: string;
    bibName: string;
    bibNumber: string | null;
    paymentStatus: string | null;
    kitCollectedAt: string | null;
    user: { id: string; firstName: string; lastName: string; email: string; phone: string | null };
  } | null;
  raceCategory: { id: string; distance: string; title: string } | null;
}

export interface ApiBibList {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    total: number;
    available: number;
    assigned: number;
    issued: number;
    lostOrDamaged: number;
    voided: number;
    runnersMissingBib: number;
  };
  races: Array<{ id: string; distance: string; title: string }>;
  bibs: ApiBib[];
}

export const api = {
  adminBibs: {
    list: (query: { q?: string; status?: ApiBibStatus; raceCategoryId?: string; page?: number; limit?: number }, ctx: CallContext) => {
      const qs = new URLSearchParams();
      if (query.q) qs.set("q", query.q);
      if (query.status) qs.set("status", query.status);
      if (query.raceCategoryId) qs.set("raceCategoryId", query.raceCategoryId);
      if (query.page) qs.set("page", String(query.page));
      if (query.limit) qs.set("limit", String(query.limit));
      return get<ApiBibList>(`admin/bibs${qs.size ? `?${qs}` : ""}`, ctx);
    },
    runners: (query: { bucket?: string; q?: string }, ctx: CallContext) => {
      const qs = new URLSearchParams();
      if (query.bucket) qs.set("bucket", query.bucket);
      if (query.q) qs.set("q", query.q);
      return get<{
        bucket: string;
        counts: { paid: number; paidMissingBib: number; unpaid: number; registered: number; unregistered: number };
        items: Array<{
          userId: string;
          registrationId: string | null;
          registrationNumber: string | null;
          name: string;
          email: string;
          phone: string | null;
          accountStatus: string;
          raceDistance: string | null;
          raceTitle: string | null;
          paymentStatus: string;
          bibNumber: string | null;
          kitCollectedAt: string | null;
          createdAt: string;
        }>;
      }>(`admin/bibs/runners${qs.size ? `?${qs}` : ""}`, ctx);
    },
    create: (payload: { bibNumber: string; rfidTag?: string | null; registrationNumber?: string | null; raceCategoryId?: string | null; status?: ApiBibStatus; notes?: string | null }, ctx: CallContext) =>
      post<ApiBib>("admin/bibs", payload, ctx),
    update: (id: string, payload: { bibNumber?: string; rfidTag?: string | null; status?: ApiBibStatus; registrationNumber?: string | null; notes?: string | null }, ctx: CallContext) =>
      send<ApiBib>("PATCH", `admin/bibs/${id}`, payload, ctx),
    remove: (id: string, ctx: CallContext) =>
      request<{ deleted: boolean; bibNumber: string }>(`admin/bibs/${id}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    removeByRegistration: (registrationNumber: string, ctx: CallContext) =>
      request<{ deleted: boolean; bibNumber: string | null }>(`admin/bibs/by-registration/${encodeURIComponent(registrationNumber)}`, {
        method: "DELETE",
        headers: contextHeaders(ctx),
      }),
    autoAllocateOne: (registrationNumber: string, ctx: CallContext) =>
      post<ApiBib>(`admin/bibs/auto-allocate/${encodeURIComponent(registrationNumber)}`, {}, ctx),
    previewAutoAllocate: (ctx: CallContext) =>
      get<{
        total: number;
        items: Array<{
          registrationNumber: string;
          runnerName: string;
          raceDistance: string;
          estimatedFinishTime: string | null;
          proposedBib: string | null;
        }>;
      }>("admin/bibs/auto-allocate-preview", ctx),
    exportCsv: (format: "printer" | "timing", ctx: CallContext) =>
      get<{ filename: string; csv: string }>(`admin/bibs/export?format=${format}`, ctx),
    autoAllocateAll: (ctx: CallContext) =>
      post<{
        assigned: number;
        skipped: number;
        failures: Array<{ row: number; registrationNumber: string; runnerName: string; reason: string }>;
        message: string;
      }>("admin/bibs/auto-allocate-all", {}, ctx),
    bulkUpload: (items: Array<{ registrationNumber: string; bibNumber: string; rfidTag?: string | null }>, ctx: CallContext) =>
      post<{
        assignedCount: number;
        skippedCount: number;
        assigned: Array<{ registrationNumber: string; bibNumber: string; rfidTag: string | null }>;
        skipped: Array<{ row: number; registrationNumber: string; runnerName: string; bibNumber: string; reason: string }>;
      }>("admin/bibs/bulk-upload", { items }, ctx),
  },
  // Runners connecting with each other (runner accounts only, checked by the API)
  connections: {
    summary: (ctx: CallContext) => get<ApiConnectionSummary>("connections/summary", ctx),
    search: (q: string, ctx: CallContext) => get<{ people: ApiRunnerCard[] }>(`connections/search?q=${encodeURIComponent(q)}`, ctx),
    suggestions: (ctx: CallContext) => get<{ people: ApiRunnerCard[] }>("connections/suggestions", ctx),
    list: (list: ApiConnectionList, cursor: string | undefined, ctx: CallContext) => get<ApiConnectionPage>(`connections/${list}${cursorQuery(cursor)}`, ctx),
    blocked: (ctx: CallContext) => get<{ people: ApiRunnerRef[] }>("connections/blocked", ctx),
    connect: (userId: string, ctx: CallContext) => put<ApiConnection>(`connections/${userId}`, ctx),
    disconnect: (userId: string, ctx: CallContext) => remove<ApiConnection>(`connections/${userId}`, ctx),
    accept: (userId: string, ctx: CallContext) => put<ApiConnection>(`connections/requests/${userId}`, ctx),
    decline: (userId: string, ctx: CallContext) => remove<ApiConnection>(`connections/requests/${userId}`, ctx),
    block: (userId: string, ctx: CallContext) => put<ApiConnection>(`connections/${userId}/block`, ctx),
    unblock: (userId: string, ctx: CallContext) => remove<ApiConnection>(`connections/${userId}/block`, ctx),
  },

  // 24-hour statuses (runner accounts only, checked by the API)
  statuses: {
    list: (ctx: CallContext) => get<ApiStatusFeed>("statuses", ctx),
    /** One request: text, colour and the optional photo or video. */
    create: (form: FormData, ctx: CallContext) =>
      request<ApiStatus>("statuses", { method: "POST", headers: contextHeaders(ctx), body: form, cache: "no-store", signal: AbortSignal.timeout(180_000) }),
    createText: (payload: { body: string; background: ApiStatusBackground }, ctx: CallContext) => post<ApiStatus>("statuses", payload, ctx),
    update: (id: string, payload: { body: string; background?: ApiStatusBackground }, ctx: CallContext) => send<ApiStatus>("PATCH", `statuses/${id}`, payload, ctx),
    remove: (id: string, ctx: CallContext) => remove<{ deleted: boolean }>(`statuses/${id}`, ctx),
    view: (id: string, ctx: CallContext) => put<{ seen: boolean }>(`statuses/${id}/view`, ctx),
    viewers: (id: string, ctx: CallContext) => get<ApiStatusViewers>(`statuses/${id}/viewers`, ctx),
    report: (id: string, reason: ApiFeedReportReason, details: string | undefined, ctx: CallContext) =>
      post<{ reported: boolean }>(`statuses/${id}/report`, { reason, ...(details ? { details } : {}) }, ctx),
    adminReports: (query: { status?: ApiFeedReportStatus; page?: number }, ctx: CallContext) => {
      const params = new URLSearchParams();
      if (query.status) params.set("status", query.status);
      if (query.page && query.page > 1) params.set("page", String(query.page));
      const qs = params.toString();
      return get<ApiStatusReportList>(`admin/status-reports${qs ? `?${qs}` : ""}`, ctx);
    },
    resolveReport: (id: string, action: "REMOVE" | "DISMISS", ctx: CallContext) =>
      send<{ resolved: boolean }>("PATCH", `admin/status-reports/${id}/resolve`, { action }, ctx),
  },

  // Member feed (signed-in members; publishing is for influencers, checked by the API)
  feed: {
    list: (query: { cursor?: string; filter?: ApiFeedFilter }, ctx: CallContext) => {
      const params = new URLSearchParams();
      if (query.cursor) params.set("cursor", query.cursor);
      if (query.filter) params.set("filter", query.filter);
      const qs = params.toString();
      return get<ApiFeedPage>(`feed${qs ? `?${qs}` : ""}`, ctx);
    },
    post: (id: string, ctx: CallContext) => get<ApiFeedPost>(`feed/${encodeURIComponent(id)}`, ctx),
    create: (payload: { body?: string; mediaIds?: string[]; videoUrl?: string }, ctx: CallContext) => post<ApiFeedPost>("feed", payload, ctx),
    update: (id: string, body: string, ctx: CallContext) => send<ApiFeedPost>("PATCH", `feed/${id}`, { body }, ctx),
    remove: (id: string, ctx: CallContext) => request<{ deleted: boolean }>(`feed/${id}`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    upload: (form: FormData, ctx: CallContext) =>
      request<ApiFeedMedia>("feed/media", { method: "POST", headers: contextHeaders(ctx), body: form, cache: "no-store", signal: AbortSignal.timeout(180_000) }),
    discardMedia: (id: string, ctx: CallContext) => request<{ deleted: boolean }>(`feed/media/${id}`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    setLike: (id: string, liked: boolean, ctx: CallContext) =>
      request<{ liked: boolean; likeCount: number }>(`feed/${id}/like`, { method: liked ? "PUT" : "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    setSave: (id: string, saved: boolean, ctx: CallContext) =>
      request<{ saved: boolean }>(`feed/${id}/save`, { method: saved ? "PUT" : "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    share: (id: string, ctx: CallContext) => post<{ shareCount: number }>(`feed/${id}/share`, {}, ctx),
    comments: (id: string, cursor: string | undefined, ctx: CallContext) => get<ApiFeedCommentPage>(`feed/${id}/comments${cursorQuery(cursor)}`, ctx),
    replies: (id: string, commentId: string, cursor: string | undefined, ctx: CallContext) =>
      get<ApiFeedCommentPage>(`feed/${id}/comments/${commentId}/replies${cursorQuery(cursor)}`, ctx),
    addComment: (id: string, body: string, parentId: string | undefined, ctx: CallContext) =>
      post<ApiFeedComment>(`feed/${id}/comments`, { body, ...(parentId ? { parentId } : {}) }, ctx),
    deleteComment: (commentId: string, ctx: CallContext) =>
      request<{ commentCount: number }>(`feed/comments/${commentId}`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    report: (id: string, reason: ApiFeedReportReason, details: string | undefined, ctx: CallContext) =>
      post<{ reported: boolean }>(`feed/${id}/report`, { reason, ...(details ? { details } : {}) }, ctx),
    adminReports: (query: { status?: ApiFeedReportStatus; page?: number }, ctx: CallContext) => {
      const params = new URLSearchParams();
      if (query.status) params.set("status", query.status);
      if (query.page && query.page > 1) params.set("page", String(query.page));
      const qs = params.toString();
      return get<ApiFeedReportList>(`admin/feed-reports${qs ? `?${qs}` : ""}`, ctx);
    },
    resolveReport: (id: string, action: "REMOVE" | "DISMISS", ctx: CallContext) =>
      send<{ resolved: boolean }>("PATCH", `admin/feed-reports/${id}/resolve`, { action }, ctx),
  },

  // Health
  checkHealth: () => request<{ status: string; service: string }>("health"),

  // Authentication & identity (all logic lives in NestJS)
  auth: {
    /** Public settings, e.g. whether email verification is currently required. */
    config: (ctx?: CallContext) =>
      request<{ requireEmailVerification: boolean }>("auth/config", { headers: contextHeaders(ctx), cache: "no-store" }),

    checkAvailability: (payload: { email: string; mobile: string }, ctx?: CallContext) =>
      post<{ available: boolean; emailTaken: boolean; mobileTaken: boolean }>("auth/check-availability", payload, ctx),

    signup: (
      payload: { firstName: string; lastName: string; email: string; mobile: string; password: string },
      ctx?: CallContext
    ) =>
      post<{
        needsVerification: boolean;
        email: string;
        session: ApiSession | null;
        user: ApiUser;
      }>("auth/signup", payload, ctx),

    adminSetup: (
      payload: {
        firstName: string;
        lastName: string;
        email: string;
        mobile: string;
        password: string;
        setupKey: string;
      },
      ctx?: CallContext
    ) =>
      post<{
        needsVerification: boolean;
        email: string;
        session: ApiSession | null;
        user: ApiUser;
      }>("auth/admin-setup", payload, ctx),

    login: (payload: { identifier: string; password: string }, ctx?: CallContext) =>
      post<{ session: ApiSession; user: ApiUser }>("auth/login", payload, ctx),

    refresh: (refreshToken: string, ctx?: CallContext) =>
      post<{ session: ApiSession }>("auth/refresh", { refreshToken }, ctx),

    logout: (ctx: CallContext) => post<{ success: boolean }>("auth/logout", {}, ctx),

    resendVerification: (email: string, ctx?: CallContext) =>
      post<{ success: boolean }>("auth/resend-verification", { email }, ctx),

    verifyEmail: (tokenHash: string, type: "signup" | "email", ctx?: CallContext) =>
      post<{ session: ApiSession; user: ApiUser }>("auth/verify-email", { tokenHash, type }, ctx),

    forgotPassword: (email: string, ctx?: CallContext) =>
      post<{ success: boolean }>("auth/forgot-password", { email }, ctx),

    resetPassword: (payload: { tokenHash: string; password: string }, ctx?: CallContext) =>
      post<{ success: boolean }>("auth/reset-password", payload, ctx),

    changePassword: (payload: { currentPassword: string; newPassword: string }, ctx: CallContext) =>
      post<{ success: boolean }>("auth/change-password", payload, ctx),

    deleteAccount: (ctx: CallContext) =>
      request<{ success: boolean }>("auth/account", {
        method: "DELETE",
        headers: contextHeaders(ctx),
        cache: "no-store",
      }),

    me: (ctx: CallContext) =>
      request<ApiUser>("auth/me", { headers: contextHeaders(ctx), cache: "no-store" }),
  },

  /** Registrations. Every call needs the signed-in user (token); the backend decides who the user is. */
  registrations: {
    /** The signed-in user's registration, if any. */
    me: (ctx: CallContext) =>
      request<MyRegistration>("registrations/me", { headers: contextHeaders(ctx), cache: "no-store" }),

    team: (payload: unknown, ctx: CallContext) =>
      post<{ success: boolean; profile: unknown; teamJoinCode: string }>("registrations/team", payload, ctx),
    corporate: (payload: unknown, ctx: CallContext) =>
      post<{ success: boolean; profile: unknown }>("registrations/corporate", payload, ctx),
    school: (payload: unknown, ctx: CallContext) =>
      post<{ success: boolean; profile: unknown }>("registrations/school", payload, ctx),
    sponsor: (payload: unknown, ctx: CallContext) =>
      post<{ success: boolean; profile: unknown }>("registrations/sponsor", payload, ctx),
    vendor: (payload: unknown, ctx: CallContext) =>
      post<{ success: boolean; profile: unknown }>("registrations/vendor", payload, ctx),
    tourism: (payload: unknown, ctx: CallContext) =>
      post<{ success: boolean; profile: unknown }>("registrations/tourism", payload, ctx),

    registerGroupWithAccount: (
      type: "team" | "corporate" | "school" | "sponsor" | "vendor" | "tourism",
      payload: { account: unknown; registration: unknown }
    ) =>
      post<{ success: boolean; profile: unknown; teamJoinCode?: string; session?: ApiSession }>(
        `registrations/${type}/register-with-account`,
        payload
      ),
  },

  support: {
    /** Raises a ticket for the signed-in user. Sender details come from the account, not from this payload. */
    createMyTicket: (payload: { topic: string; priority: "NORMAL" | "URGENT"; subject: string; message: string }, ctx: CallContext) =>
      post<ApiCreatedTicket>("support/tickets", payload, ctx),
    /** The signed-in user's own tickets, newest first. */
    listMine: (ctx: CallContext) => get<ApiMyTicket[]>("support/tickets/me", ctx),
  },

  /** Club communities (create, browse, join requests). Chat itself goes through app/api/chat. */
  community: {
    list: (query: { q?: string; page?: number }, ctx: CallContext) => {
      const params = new URLSearchParams();
      if (query.q) params.set("q", query.q);
      if (query.page && query.page > 1) params.set("page", String(query.page));
      const qs = params.toString();
      return get<ApiCommunityPage>(`communities${qs ? `?${qs}` : ""}`, ctx);
    },
    mine: (ctx: CallContext) => get<ApiMyCommunity[]>("communities/mine", ctx),
    /** The community info page (members, or anyone for a public, active community). */
    detail: (communityId: string, ctx: CallContext) => get<ApiCommunityDetail>(`communities/${communityId}`, ctx),
    create: (payload: ApiCommunityInput, ctx: CallContext) =>
      post<ApiCommunity & { added: number }>("communities", payload, ctx),
    /** Organiser: their registered runners, for the member picker when creating a community. */
    roster: (ctx: CallContext) => get<ApiEligibleCommunityRunner[]>("communities/roster", ctx),
    /** Organiser: how many communities they may own (5 unless raised), how many they have, and their request for more. */
    quota: (ctx: CallContext) => get<ApiCommunityQuota>("communities/quota", ctx),
    requestQuota: (payload: { requested: number; reason: string }, ctx: CallContext) => post<ApiCommunityQuota>("communities/quota/appeal", payload, ctx),
    updateQuotaAppeal: (payload: { requested: number; reason: string }, ctx: CallContext) =>
      send<ApiCommunityQuota>("PATCH", "communities/quota/appeal", payload, ctx),
    withdrawQuotaAppeal: (ctx: CallContext) =>
      request<ApiCommunityQuota>("communities/quota/appeal", { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    limitAppeal: (communityId: string, payload: { requestedLimit: number; reason: string }, ctx: CallContext) =>
      post<ApiCommunity>(`communities/${communityId}/limit-appeal`, payload, ctx),
    updateLimitAppeal: (communityId: string, payload: { requestedLimit: number; reason: string }, ctx: CallContext) =>
      send<ApiCommunity>("PATCH", `communities/${communityId}/limit-appeal`, payload, ctx),
    withdrawLimitAppeal: (communityId: string, ctx: CallContext) =>
      request<ApiCommunity>(`communities/${communityId}/limit-appeal`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    requestJoin: (communityId: string, note: string | undefined, ctx: CallContext) =>
      post<{ status: "PENDING" }>(`communities/${communityId}/join-requests`, note ? { note } : {}, ctx),
    requests: (communityId: string, ctx: CallContext) => get<ApiJoinRequest[]>(`communities/${communityId}/join-requests`, ctx),
    decide: (requestId: string, approve: boolean, ctx: CallContext) =>
      post<{ status: "APPROVED" | "REJECTED" }>(`communities/join-requests/${requestId}/${approve ? "approve" : "reject"}`, {}, ctx),
    leave: (communityId: string, ctx: CallContext) => post<{ left: true }>(`communities/${communityId}/leave`, {}, ctx),
    members: (communityId: string, ctx: CallContext) => get<ApiCommunityMember[]>(`communities/${communityId}/members`, ctx),
    eligibleRunners: (communityId: string, ctx: CallContext) =>
      get<ApiEligibleCommunityRunner[]>(`communities/${communityId}/eligible-runners`, ctx),
    addMembers: (communityId: string, userIds: string[], ctx: CallContext) =>
      post<{ added: number }>(`communities/${communityId}/members`, { userIds }, ctx),
    removeMember: (communityId: string, userId: string, ctx: CallContext) =>
      request<{ removed: true }>(`communities/${communityId}/members/${userId}`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    setMemberRole: (communityId: string, userId: string, role: "ADMIN" | "MEMBER", ctx: CallContext) =>
      send<ApiCommunityMember>("PATCH", `communities/${communityId}/members/${userId}`, { role }, ctx),
    update: (communityId: string, payload: Partial<ApiCommunityInput>, ctx: CallContext) =>
      send<ApiCommunity>("PATCH", `communities/${communityId}`, payload, ctx),
    remove: (communityId: string, ctx: CallContext) =>
      request<{ deleted: true }>(`communities/${communityId}`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
  },

  /** Training attendance in a community. */
  training: {
    mine: (communityId: string, ctx: CallContext) => get<ApiMyTraining>(`communities/${communityId}/training`, ctx),
    checkIn: (communityId: string, position: { latitude: number; longitude: number; accuracy: number }, ctx: CallContext) =>
      post<{ status: string; distanceM: number }>(`communities/${communityId}/training/check-in`, position, ctx),
    report: (communityId: string, days: number, ctx: CallContext) => get<ApiTrainingReport>(`communities/${communityId}/training/report?days=${days}`, ctx),
    schedule: (communityId: string, slots: ApiTrainingSlot[], ctx: CallContext) =>
      send<{ saved: number }>("PUT", `communities/${communityId}/training/schedule`, { slots }, ctx),
    addSession: (communityId: string, session: ApiTrainingSessionInput, ctx: CallContext) =>
      post<ApiTrainingSession>(`communities/${communityId}/training/sessions`, session, ctx),
    cancelSession: (communityId: string, sessionId: string, cancelled: boolean, ctx: CallContext) =>
      send<ApiTrainingSession>("PATCH", `communities/${communityId}/training/sessions/${sessionId}`, { cancelled }, ctx),
    updateSession: (communityId: string, sessionId: string, session: ApiTrainingSessionInput, ctx: CallContext) =>
      send<ApiTrainingSession>("PUT", `communities/${communityId}/training/sessions/${sessionId}`, session, ctx),
    deleteSession: (communityId: string, sessionId: string, ctx: CallContext) =>
      request<{ deleted: true }>(`communities/${communityId}/training/sessions/${sessionId}`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    mark: (communityId: string, sessionId: string, userId: string, payload: { present: boolean; reason: string }, ctx: CallContext) =>
      send<{ present: boolean }>("PUT", `communities/${communityId}/training/sessions/${sessionId}/members/${userId}`, payload, ctx),
  },

  /** Live chat. The browser reaches these only through app/api/chat (which holds the session); see lib/chat/proxy.ts. */
  chat: {
    /** Forwards one allow-listed chat call as the signed-in user. */
    call: (method: "GET" | "POST" | "DELETE", endpoint: string, body: unknown, ctx: CallContext) =>
      request<unknown>(endpoint, {
        method,
        headers: contextHeaders(ctx),
        body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
        cache: "no-store",
      }),
  },

  /** The signed-in person's own profile photo (stored on Cloudflare R2 by the API). */
  profile: {
    uploadAvatar: (form: FormData, ctx: CallContext) =>
      request<{ avatarUrl: string }>("users/me/avatar", { method: "POST", headers: contextHeaders(ctx), body: form, cache: "no-store" }),
    removeAvatar: (ctx: CallContext) =>
      request<{ avatarUrl: null }>("users/me/avatar", { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
  },

  notifications: {
    mine: (ctx: CallContext, category?: string, limit = 30) => {
      const params = new URLSearchParams();
      if (category && category !== "ALL") params.set("category", category);
      params.set("limit", String(limit));
      return get<ApiNotificationFeed>(`notifications/me?${params.toString()}`, ctx);
    },
    markRead: (id: string, ctx: CallContext) =>
      send<{ updated: number }>("PATCH", `notifications/${encodeURIComponent(id)}/read`, {}, ctx),
    markAllRead: (ctx: CallContext) =>
      send<{ updated: number }>("PATCH", "notifications/read-all", {}, ctx),
  },

  payments: {
    /** Creates (or reuses) the gateway order for one of the signed-in runner's checkouts. */
    createRunnerOrder: (ctx: CallContext, checkoutId?: string) =>
      post<ApiPaymentOrder>(
        checkoutId ? `payments/runner/order?checkout=${encodeURIComponent(checkoutId)}` : "payments/runner/order",
        {},
        ctx,
      ),
    /** Sends what Checkout returned; the API verifies the signature and creates the registration. */
    verifyRunnerPayment: (
      payload: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string },
      ctx: CallContext,
    ) => post<{ paymentStatus: string; registrationNumber: string }>("payments/runner/verify", payload, ctx),
    createVendorStallOrder: (stallId: string, ctx: CallContext) =>
      post<ApiVendorStallOrder>("payments/vendor/stall-order", { stallId }, ctx),
    cancelGroupOrder: (orderId: string, ctx: CallContext) =>
      post<{ status: "CANCELLED" }>(`payments/group/orders/${encodeURIComponent(orderId)}/cancel`, {}, ctx),
    listGroupOrders: (ctx: CallContext) => get<ApiGroupPaymentOrder[]>("payments/group/orders", ctx),
    createGroupOrder: (payload: { registrationIds?: string[]; draftUserIds?: string[]; raceCategoryId?: string }, ctx: CallContext) =>
      post<{
        orderId: string;
        amountPaise: number;
        currency: string;
        keyId: string;
        runnerCount: number;
        receipt: string;
        prefill: { name: string; email: string; contact: string };
      }>("payments/group/order", payload, ctx),
    verifyGroupPayment: (
      payload: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string },
      ctx: CallContext,
    ) => post<{ status: "CONFIRMED" | "REFUND_DUE"; confirmedCount: number; bibsAssigned: number; reason?: string }>("payments/group/verify", payload, ctx),
    verifyVendorStallPayment: (
      payload: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string },
      ctx: CallContext,
    ) => post<ApiVendorStallVerifyResult>("payments/vendor/stall-verify", payload, ctx),
    /** Order for an accepted tourism booking (any signed-in guest; the amount is the stored booking total). */
    createTourismOrder: (bookingId: string, ctx: CallContext) => post<ApiTourismOrder>("payments/tourism/order", { bookingId }, ctx),
    verifyTourismPayment: (
      payload: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string },
      ctx: CallContext,
    ) => post<ApiTourismVerifyResult>("payments/tourism/verify", payload, ctx),
    /** Order for a payment request the organisers released to this sponsor (the amount is the stored request). */
    createSponsorOrder: (paymentId: string, ctx: CallContext) => post<ApiSponsorOrder>("payments/sponsor/order", { paymentId }, ctx),
    verifySponsorPayment: (
      payload: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string },
      ctx: CallContext,
    ) => post<ApiSponsorVerifyResult>("payments/sponsor/verify", payload, ctx),
  },

  /** Tourism marketplace: public packages, guest bookings, partner portal and staff oversight. */
  raceDay: {
    /** The runner's paid races: race location, Maps link, check-in window and arrival. */
    mine: (ctx: CallContext) => get<ApiRaceDayMine>("race-day/me", ctx),
    checkIn: (payload: { registrationId: string; latitude: number; longitude: number; accuracyM?: number }, ctx: CallContext) =>
      post<ApiRaceDayCheckInResult>("race-day/me/check-in", payload, ctx),
    /** Staff: latitude and longitude from a pasted Google Maps link (short links too) or "lat, lng". */
    resolveMapsLink: (link: string, ctx: CallContext) =>
      post<{ latitude: number; longitude: number; resolvedFrom: "text" | "link" }>("admin/race-day/resolve-link", { link }, ctx),
    arrivals: (query: { categoryId?: string; status?: ApiArrivalFilter; q?: string; page?: number }, ctx: CallContext) => {
      const params = new URLSearchParams();
      if (query.categoryId) params.set("categoryId", query.categoryId);
      if (query.status && query.status !== "all") params.set("status", query.status);
      if (query.q) params.set("q", query.q);
      if (query.page && query.page > 1) params.set("page", String(query.page));
      const qs = params.toString();
      return get<ApiArrivalList>(`admin/race-day/arrivals${qs ? `?${qs}` : ""}`, ctx);
    },
    markArrival: (registrationId: string, note: string | undefined, ctx: CallContext) => post<{ id: string }>("admin/race-day/arrivals", { registrationId, ...(note ? { note } : {}) }, ctx),
    updateArrival: (id: string, note: string, ctx: CallContext) => send<{ id: string }>("PATCH", `admin/race-day/arrivals/${id}`, { note }, ctx),
    removeArrival: (id: string, ctx: CallContext) =>
      request<{ deleted: boolean; id: string }>(`admin/race-day/arrivals/${id}`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
  },
  tourism: {
    /** Approved packages for the public Tourism page (cached up to 60 s). */
    packages: () => publicGet<ApiTourismPackage[]>("tourism/packages"),
    /** One package with places left per date (always fresh, it drives booking). */
    package: (id: string) => request<ApiTourismPackageDetail>(`tourism/packages/${encodeURIComponent(id)}`, { cache: "no-store" }),
    /** A hotel / operator page: partner, its live offers (room types first) and reviews. */
    partner: (id: string) => request<ApiTourismPartnerPage>(`tourism/partners/${encodeURIComponent(id)}`, { cache: "no-store" }),
    /** Amenity list, document types and the (approximate) start line. */
    meta: () => publicGet<ApiTourismMeta>("tourism/meta"),

    createBooking: (payload: ApiTourismBookingRequest, ctx: CallContext) => post<ApiTourismGuestBooking>("tourism/bookings", payload, ctx),
    myBookings: (ctx: CallContext) => get<ApiTourismGuestBooking[]>("tourism/bookings/me", ctx),
    myBooking: (id: string, ctx: CallContext) => get<ApiTourismGuestBooking>(`tourism/bookings/${encodeURIComponent(id)}`, ctx),
    reviewBooking: (id: string, payload: { rating: number; comment?: string }, ctx: CallContext) =>
      post<ApiTourismOwnReview>(`tourism/bookings/${id}/review`, payload, ctx),

    partnerDetails: (ctx: CallContext) => get<ApiTourismPartnerDetails>("tourism/partner/details", ctx),
    updatePartnerDetails: (payload: { amenities?: string[]; latitude?: number | null; longitude?: number | null }, ctx: CallContext) =>
      send<ApiTourismPartnerDetails>("PATCH", "tourism/partner/details", payload, ctx),
    uploadPartnerDocument: (docType: string, form: FormData, ctx: CallContext) =>
      request<ApiTourismPartnerDetails>(`tourism/partner/documents?type=${encodeURIComponent(docType)}`, {
        method: "POST",
        headers: contextHeaders(ctx),
        body: form,
        cache: "no-store",
        signal: AbortSignal.timeout(60_000),
      }),
    removePartnerDocument: (docId: string, ctx: CallContext) =>
      request<ApiTourismPartnerDetails>(`tourism/partner/documents/${docId}`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    requestVerification: (ctx: CallContext) => post<ApiTourismPartnerDetails>("tourism/partner/verification/request", {}, ctx),
    partnerReviews: (ctx: CallContext) => get<{ average: number | null; count: number; reviews: ApiTourismManagedReview[] }>("tourism/partner/reviews", ctx),
    cancelMyBooking: (id: string, note: string | undefined, ctx: CallContext) =>
      post<{ success: boolean; refundDue: boolean }>(`tourism/bookings/${id}/cancel`, note ? { note } : {}, ctx),

    partnerPackages: (ctx: CallContext) => get<{ partnerStatus: string; packages: ApiTourismOwnerPackage[] }>("tourism/partner/packages", ctx),
    createPackage: (payload: ApiTourismPackageInput, ctx: CallContext) => post<ApiTourismOwnerPackage>("tourism/partner/packages", payload, ctx),
    updatePackage: (id: string, payload: Partial<ApiTourismPackageInput> & { version?: string }, ctx: CallContext) =>
      send<ApiTourismOwnerPackage>("PATCH", `tourism/partner/packages/${id}`, payload, ctx),
    submitPackage: (id: string, ctx: CallContext) => post<ApiTourismOwnerPackage>(`tourism/partner/packages/${id}/submit`, {}, ctx),
    withdrawPackage: (id: string, ctx: CallContext) => post<ApiTourismOwnerPackage>(`tourism/partner/packages/${id}/withdraw`, {}, ctx),
    deletePackage: (id: string, ctx: CallContext) =>
      request<{ success: boolean }>(`tourism/partner/packages/${id}`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    uploadPackagePhoto: (id: string, form: FormData, ctx: CallContext) =>
      request<{ imageUrl: string; backToReview?: boolean }>(`tourism/partner/packages/${id}/photo`, {
        method: "POST",
        headers: contextHeaders(ctx),
        body: form,
        cache: "no-store",
        signal: AbortSignal.timeout(60_000),
      }),
    removePackagePhoto: (id: string, ctx: CallContext) =>
      request<{ imageUrl: null; backToReview?: boolean }>(`tourism/partner/packages/${id}/photo`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),

    partnerBookings: (ctx: CallContext) => get<ApiTourismPartnerBooking[]>("tourism/partner/bookings", ctx),
    acceptBooking: (id: string, note: string | undefined, ctx: CallContext) =>
      post<{ success: boolean }>(`tourism/partner/bookings/${id}/accept`, note ? { note } : {}, ctx),
    declineBooking: (id: string, reason: string, ctx: CallContext) => post<{ success: boolean }>(`tourism/partner/bookings/${id}/decline`, { reason }, ctx),
    checkInBooking: (id: string, ctx: CallContext) => post<{ success: boolean }>(`tourism/partner/bookings/${id}/check-in`, {}, ctx),
    noShowBooking: (id: string, ctx: CallContext) => post<{ success: boolean }>(`tourism/partner/bookings/${id}/no-show`, {}, ctx),
    partnerCancelBooking: (id: string, reason: string, ctx: CallContext) =>
      post<{ success: boolean }>(`tourism/partner/bookings/${id}/cancel`, { reason }, ctx),

    adminPackages: (ctx: CallContext) => get<ApiTourismAdminPackage[]>("admin/tourism/packages", ctx),
    reviewPackage: (id: string, decision: "approve" | "reject" | "hide", note: string | undefined, version: string | undefined, ctx: CallContext) =>
      post<ApiTourismOwnerPackage>(`admin/tourism/packages/${id}/review`, { decision, ...(note ? { note } : {}), ...(version ? { version } : {}) }, ctx),
    featurePackage: (id: string, featured: boolean, ctx: CallContext) => post<ApiTourismOwnerPackage>(`admin/tourism/packages/${id}/feature`, { featured }, ctx),
    adminDeletePackage: (id: string, ctx: CallContext) =>
      request<{ success: boolean }>(`admin/tourism/packages/${id}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    adminUpdatePackage: (id: string, payload: Partial<ApiTourismPackageInput> & { reason: string; version?: string }, ctx: CallContext) =>
      send<ApiTourismOwnerPackage>("PATCH", `admin/tourism/packages/${id}`, payload, ctx),
    adminBookings: (ctx: CallContext) => get<ApiTourismAdminBooking[]>("admin/tourism/bookings", ctx),
    adminEditBooking: (id: string, payload: ApiTourismBookingEdit, ctx: CallContext) =>
      send<ApiTourismAdminBooking>("PATCH", `admin/tourism/bookings/${id}`, payload, ctx),
    adminPartners: (ctx: CallContext) => get<ApiTourismAdminPartner[]>("admin/tourism/partners", ctx),
    adminVerifyPartner: (id: string, payload: { verified: boolean; note?: string }, ctx: CallContext) =>
      post<{ success: boolean; state: string }>(`admin/tourism/partners/${id}/verification`, payload, ctx),
    adminReviews: (ctx: CallContext) => get<ApiTourismManagedReview[]>("admin/tourism/reviews", ctx),
    adminSetReviewHidden: (id: string, hidden: boolean, reason: string | undefined, ctx: CallContext) =>
      post<{ success: boolean }>(`admin/tourism/reviews/${id}/visibility`, { hidden, ...(reason ? { reason } : {}) }, ctx),
    addReviewReply: (reviewId: string, body: string, ctx: CallContext) =>
      post<ApiTourismReviewReply>(`tourism/reviews/${reviewId}/replies`, { body }, ctx),
    updateReply: (replyId: string, body: string, ctx: CallContext) =>
      send<ApiTourismReviewReply>("PATCH", `tourism/replies/${replyId}`, { body }, ctx),
    deleteReview: (reviewId: string, ctx: CallContext) =>
      request<{ success: boolean }>(`tourism/reviews/${reviewId}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    deleteReply: (replyId: string, ctx: CallContext) =>
      request<{ success: boolean }>(`tourism/replies/${replyId}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    reportReview: (reviewId: string, reason: string, ctx: CallContext) =>
      post<ApiTourismReportResult>(`tourism/reviews/${reviewId}/report`, { reason }, ctx),
    reportReply: (replyId: string, reason: string, ctx: CallContext) =>
      post<ApiTourismReportResult>(`tourism/replies/${replyId}/report`, { reason }, ctx),
    adminDeleteReview: (reviewId: string, ctx: CallContext) =>
      request<{ success: boolean }>(`admin/tourism/reviews/${reviewId}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    adminDeleteReply: (replyId: string, ctx: CallContext) =>
      request<{ success: boolean }>(`admin/tourism/replies/${replyId}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    adminReports: (ctx: CallContext, status?: "OPEN" | "RESOLVED" | "DISMISSED") =>
      get<ApiTourismReviewReport[]>(`admin/tourism/reports${status ? `?status=${status}` : ""}`, ctx),
    adminResolveReport: (id: string, payload: { status: "RESOLVED" | "DISMISSED"; action?: ApiTourismReportAction; note?: string }, ctx: CallContext) =>
      post<{ success: boolean; action: string; closed: number }>(`admin/tourism/reports/${id}/resolve`, payload, ctx),
    createPackageReport: (packageId: string, payload: { category: ApiTourismPackageReportCategory; reason: string }, ctx: CallContext) =>
      post<{ success: boolean; alreadyReported: boolean; report: ApiTourismPackageReport }>(`tourism/packages/${packageId}/reports`, payload, ctx),
    myPackageReports: (ctx: CallContext) =>
      get<ApiTourismPackageReport[]>("tourism/package-reports/me", ctx),
    updateMyPackageReport: (reportId: string, payload: { category?: ApiTourismPackageReportCategory; reason?: string }, ctx: CallContext) =>
      send<ApiTourismPackageReport>("PATCH", `tourism/package-reports/${reportId}`, payload, ctx),
    deleteMyPackageReport: (reportId: string, ctx: CallContext) =>
      request<{ success: boolean }>(`tourism/package-reports/${reportId}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    adminPackageReports: (ctx: CallContext, status?: "OPEN" | "RESOLVED" | "DISMISSED") =>
      get<ApiTourismPackageReport[]>(`admin/tourism/package-reports${status ? `?status=${status}` : ""}`, ctx),
    adminResolvePackageReport: (reportId: string, payload: { status: "RESOLVED" | "DISMISSED"; action?: ApiTourismPackageReportAction; note?: string }, ctx: CallContext) =>
      send<{ success: boolean; action: string; closed: number }>("PATCH", `admin/tourism/package-reports/${reportId}`, payload, ctx),
    adminDeletePackageReport: (reportId: string, ctx: CallContext) =>
      request<{ success: boolean }>(`admin/tourism/package-reports/${reportId}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    adminCancelBooking: (id: string, reason: string, ctx: CallContext) =>
      post<{ success: boolean; refundDue: boolean }>(`admin/tourism/bookings/${id}/cancel`, { reason }, ctx),
    markRefunded: (id: string, payload: { reference: string; note?: string }, ctx: CallContext) =>
      post<{ success: boolean }>(`admin/tourism/bookings/${id}/refunded`, payload, ctx),
  },

  runners: {
    registerWithAccount: (payload: { account: unknown; registration: unknown }) =>
      post<ApiRunnerRegisterResult & { session?: ApiSession | null }>("runners/register-with-account", payload),

    register: (payload: unknown, ctx: CallContext) => post<ApiRunnerRegisterResult>("runners/register", payload, ctx),

    /** A runner who registered with "choose my race later" enters a race; payment follows as usual. */
    chooseRace: (
      payload: { categoryDistance: string; selectedAddons?: string[]; couponCode?: string; estimatedFinishTime?: string },
      ctx: CallContext,
    ) => post<ApiRunnerRegisterResult>("runners/me/race", payload, ctx),

    /** What the pay page shows (default: the latest race chosen). */
    checkout: (ctx: CallContext, id?: string) =>
      get<ApiRunnerCheckout>(id ? `runners/me/checkout?id=${encodeURIComponent(id)}` : "runners/me/checkout", ctx),

    /** Owner or staff only. */
    get: (registrationNumber: string, ctx: CallContext) =>
      request<Record<string, unknown>>(`runners/${encodeURIComponent(registrationNumber)}`, {
        headers: contextHeaders(ctx),
        cache: "no-store",
      }),

    /** The signed-in runner's registration, bib, kit status and result. */
    me: (ctx: CallContext, reg?: string) =>
      get<ApiRunnerRegistration>(reg ? `runners/me?reg=${encodeURIComponent(reg)}` : "runners/me", ctx),

    updateMedical: (
      payload: {
        emergencyName: string;
        emergencyRelation: string;
        emergencyPhone: string;
        bloodGroup: string;
        medicalNotes?: string;
      },
      ctx: CallContext
    ) => send<ApiRunnerRegistration>("PATCH", "runners/me/medical", payload, ctx),

    updateProfile: (
      payload: {
        firstName: string;
        lastName: string;
        phone: string;
        bibName: string;
        tshirtSize: string;
        city: string;
        state: string;
        pincode: string;
        country?: string;
        runningClub?: string;
      },
      ctx: CallContext
    ) => send<ApiRunnerRegistration>("PATCH", "runners/me/profile", payload, ctx),

    submitAppeal: (payload: { categoryId: string; reason: string }, ctx: CallContext) =>
      post<ApiRunnerLateAppeal>("runners/me/appeals", payload, ctx),

    submitPublicAppeal: (payload: { categoryId: string; reason: string; email: string; fullName: string; phone?: string }) =>
      post<ApiRunnerLateAppeal>("runners/appeals", payload),

    myAppeals: (ctx: CallContext) => get<ApiRunnerLateAppeal[]>("runners/me/appeals", ctx),

    appealsByEmail: (email: string) =>
      request<ApiRunnerLateAppeal[]>(`runners/appeals/by-email?email=${encodeURIComponent(email)}`, { cache: "no-store" }),

    revokeRace: (ctx: CallContext, registrationNumber: string) =>
      post<{ success: boolean }>(`runners/me/revoke-race?reg=${encodeURIComponent(registrationNumber)}`, {}, ctx),
  },

  volunteers: {
    registerWithAccount: (payload: { account: unknown; registration: unknown }) =>
      post<{ success: boolean; id: string; fullName: string; status: string; session?: ApiSession }>(
        "volunteers/register-with-account",
        payload
      ),

    register: (payload: unknown, ctx: CallContext) =>
      post<{ success: boolean; id: string; fullName: string; status: string }>("volunteers/register", payload, ctx),

    me: (ctx: CallContext) => get<ApiVolunteerDashboard>("volunteers/me", ctx),
    checkIn: (geo: { latitude?: number; longitude?: number; accuracyM?: number }, ctx: CallContext) =>
      post<ApiAttendance>("volunteers/me/check-in", geo, ctx),
    myTasks: (ctx: CallContext) => get<ApiVolunteerTask[]>("volunteers/me/tasks", ctx),
    setMyTaskDone: (taskId: string, done: boolean, ctx: CallContext, note?: string) =>
      send<ApiVolunteerTask>("PATCH", `volunteers/me/tasks/${taskId}`, { done, note }, ctx),
    myAttendance: (month: string | undefined, ctx: CallContext) =>
      get<ApiAttendanceCalendar>(`volunteers/me/attendance${month ? `?month=${encodeURIComponent(month)}` : ""}`, ctx),
    requestAttendanceFix: (
      payload: { shiftId?: string; attendanceId?: string; checkInAt: string; checkOutAt: string; reason: string },
      ctx: CallContext,
    ) => post<ApiAttendanceRequest>("volunteers/me/attendance/requests", payload, ctx),
    checkOut: (ctx: CallContext) => post<ApiAttendance>("volunteers/me/check-out", {}, ctx),
    setStatus: (status: "ON_DUTY" | "ON_BREAK", ctx: CallContext) =>
      send<ApiVolunteer>("PATCH", "volunteers/me/status", { status }, ctx),
    setChecklistItem: (itemId: string, done: boolean, ctx: CallContext) =>
      send<{ checklist: Record<string, string> }>("PATCH", "volunteers/me/checklist", { itemId, done }, ctx),
    incidents: (ctx: CallContext) => get<ApiIncident[]>("volunteers/me/incidents", ctx),
    reportIncident: (
      payload: {
        type: string;
        severity: string;
        isSos?: boolean;
        location?: string;
        runnerBib?: string;
        description: string;
        latitude?: number;
        longitude?: number;
      },
      ctx: CallContext
    ) => post<ApiIncident>("volunteers/me/incidents", payload, ctx),
    reappeal: (reason: string, ctx: CallContext) => post<ApiVolunteer>("volunteers/me/reappeal", { reason }, ctx),
    updateMe: (payload: ApiVolunteerSelfEdit, ctx: CallContext) => send<ApiVolunteer>("PATCH", "volunteers/me", payload, ctx),
    withdraw: (reason: string, ctx: CallContext) => post<ApiVolunteer>("volunteers/me/withdraw", { reason }, ctx),
    rejoin: (ctx: CallContext) => post<ApiVolunteer>("volunteers/me/rejoin", {}, ctx),
    confirmShift: (shiftId: string, ctx: CallContext) => post<ApiVolunteerShift>(`volunteers/me/shifts/${shiftId}/confirm`, {}, ctx),
    declineShift: (shiftId: string, reason: string, ctx: CallContext) =>
      post<{ declined: boolean }>(`volunteers/me/shifts/${shiftId}/decline`, { reason }, ctx),
    messages: (ctx: CallContext) => get<{ volunteerId: string; status: string | null; messages: ApiVolunteerMessage[] }>("volunteers/me/messages", ctx),
    postMessage: (payload: { body: string; topic?: string; refId?: string }, ctx: CallContext) =>
      post<ApiVolunteerMessage>("volunteers/me/messages", payload, ctx),
  },

  influencers: {
    registerWithAccount: (payload: { account: unknown; registration: unknown }) =>
      post<{ success: boolean; id: string; fullName: string; status: string; session?: ApiSession }>(
        "influencers/register-with-account",
        payload
      ),

    register: (payload: unknown, ctx: CallContext) =>
      post<{ success: boolean; id: string; fullName: string; status: string }>("influencers/register", payload, ctx),

    options: () => publicGet<{ youtubeAuto: boolean }>("influencers/options"),
    me: (ctx: CallContext) => get<ApiInfluencerMe>("influencers/me", ctx),
    updateMe: (payload: ApiInfluencerProfileInput, ctx: CallContext) => send<ApiInfluencerMe>("PATCH", "influencers/me", payload, ctx),
    resubmit: (ctx: CallContext) => post<ApiInfluencerMe>("influencers/me/resubmit", {}, ctx),
    addAccount: (payload: ApiSocialAccountInput, ctx: CallContext) => post<ApiSocialAccount>("influencers/me/social-accounts", payload, ctx),
    updateAccount: (id: string, payload: Partial<ApiSocialAccountInput>, ctx: CallContext) =>
      send<ApiSocialAccount>("PATCH", `influencers/me/social-accounts/${id}`, payload, ctx),
    removeAccount: (id: string, ctx: CallContext) => remove<{ deleted: boolean }>(`influencers/me/social-accounts/${id}`, ctx),
    referrals: (ctx: CallContext) => get<ApiMyReferrals>("influencers/me/referrals", ctx),
    payoutDetails: (ctx: CallContext) => get<{ details: ApiPayoutDetails | null }>("influencers/me/payout-details", ctx),
    savePayoutDetails: (payload: ApiPayoutDetailsInput, ctx: CallContext) => send<{ details: ApiPayoutDetails }>("PUT", "influencers/me/payout-details", payload, ctx),
    deletePayoutDetails: (ctx: CallContext) => remove<{ deleted: boolean }>("influencers/me/payout-details", ctx),
    deleteLink: (id: string, ctx: CallContext) => remove<{ deleted: boolean }>(`influencers/me/referral-links/${id}`, ctx),
    payments: (ctx: CallContext) => get<ApiMyInfluencerPayments>("influencers/me/payments", ctx),
    requestReferrals: (note: string | undefined, ctx: CallContext) => post<ApiMyReferrals>("influencers/me/referral-request", { note }, ctx),
    createLink: (payload: ApiReferralLinkInput, ctx: CallContext) => post<{ id: string; code: string }>("influencers/me/referral-links", payload, ctx),
    updateLink: (id: string, payload: ApiReferralLinkUpdate, ctx: CallContext) =>
      send<{ id: string }>("PATCH", `influencers/me/referral-links/${id}`, payload, ctx),
  },

  referrals: {
    /** Someone opened /r/CODE. 404 when the link does not work (any more). */
    click: (payload: { code: string; visitorId: string; userAgent?: string }, ctx: CallContext) =>
      post<{ destination: string; counted: boolean }>("referrals/click", payload, ctx),
  },

  groups: {
    dashboard: (ctx: CallContext) => get<ApiGroupDashboard>("groups/dashboard", ctx),
    addRunner: (payload: ApiManagedRunnerInput, ctx: CallContext) =>
      post<{ success: boolean; count: number; runners: ApiManagedRunner[]; skipped?: number; errors?: Array<{ row: number; email: string; reason: string }> }>("groups/runners", payload, ctx),
    bulkAddRunners: (runners: ApiManagedRunnerInput[], ctx: CallContext) =>
      post<{ success: boolean; count: number; runners: ApiManagedRunner[]; skipped?: number; errors?: Array<{ row: number; email: string; reason: string }> }>("groups/runners/bulk", { runners }, ctx),
    updateRunner: (runnerUserId: string, payload: Partial<ApiManagedRunnerInput>, ctx: CallContext) =>
      send<{ success: boolean; runner: ApiManagedRunner }>("PATCH", `groups/runners/${runnerUserId}`, payload, ctx),
    deleteRunner: (runnerUserId: string, ctx: CallContext) =>
      request<{ success: boolean; deletedUserId: string }>(`groups/runners/${runnerUserId}`, {
        method: "DELETE",
        headers: contextHeaders(ctx),
        cache: "no-store",
      }),
    submitQuotaAppeal: (payload: { requestedQuota: number; reason: string }, ctx: CallContext) =>
      post<{ success: boolean; appealStatus: string; appealRequestedQuota: number }>("groups/quota-appeal", payload, ctx),
    updateProfile: (payload: Record<string, unknown>, ctx: CallContext) =>
      send<{ success: boolean }>("PATCH", "groups/profile", payload, ctx),
  },

  partners: {
    dashboard: (ctx: CallContext) => get<ApiPartnerDashboard>("partners/dashboard", ctx),
    updateProfile: (payload: Record<string, unknown>, ctx: CallContext) =>
      send<{ success: boolean }>("PATCH", "partners/profile", payload, ctx),
    vendorStalls: (ctx: CallContext) => get<ApiVendorStallsResponse>("partners/vendor/stalls", ctx),
    vendorOrders: (ctx: CallContext) => get<ApiVendorStallReceipt[]>("partners/vendor/orders", ctx),
    uploadVendorFssai: (form: FormData, ctx: CallContext) =>
      request<{ success: boolean; fssaiDocUploadedAt: string; fssaiDocType: string }>("partners/vendor/fssai-document", {
        method: "POST",
        headers: contextHeaders(ctx),
        body: form,
        cache: "no-store",
        signal: AbortSignal.timeout(60_000),
      }),
    removeVendorFssai: (ctx: CallContext) =>
      request<{ success: boolean }>("partners/vendor/fssai-document", { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    vendorProducts: (ctx: CallContext) => get<ApiVendorProducts>("partners/vendor/products", ctx),
    createVendorProduct: (payload: ApiVendorProductInput, ctx: CallContext) =>
      post<{ product: ApiVendorProduct; status: string }>("partners/vendor/products", payload, ctx),
    updateVendorProduct: (id: string, payload: Partial<ApiVendorProductInput>, ctx: CallContext) =>
      send<{ product: ApiVendorProduct; status: string }>("PATCH", `partners/vendor/products/${id}`, payload, ctx),
    deleteVendorProduct: (id: string, ctx: CallContext) =>
      request<{ deleted: boolean; status: string }>(`partners/vendor/products/${id}`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    submitVendorProducts: (stallId: string | undefined, ctx: CallContext) =>
      post<{ status: string; reserved: { stallNumber: string; expoZone: string; heldUntil: string } | null }>("partners/vendor/products/submit", stallId ? { stallId } : {}, ctx),
    vendorMessages: (ctx: CallContext) => get<{ vendorId: string; businessName: string; messages: ApiVendorMessage[] }>("partners/vendor/messages", ctx),
    postVendorMessage: (body: string, ctx: CallContext) => post<ApiVendorMessage>("partners/vendor/messages", { body }, ctx),
    vendorInterests: (ctx: CallContext) =>
      get<{
        vendorStatus: string;
        maxStallLimit: number;
        usedSlots: number;
        activeInterestCount: number;
        ownedStalls: number;
        interests: ApiStallInterest[];
        appeals: ApiVendorStallAppeal[];
        documentRequests: ApiVendorDocumentRequest[];
      }>("partners/vendor/interests", ctx),
    expressStallInterest: (stallId: string, payload: { productIds: string[]; note?: string }, ctx: CallContext) =>
      post<ApiStallInterest>(`partners/vendor/stalls/${stallId}/interest`, payload, ctx),
    withdrawStallInterest: (interestId: string, ctx: CallContext) =>
      post<ApiStallInterest>(`partners/vendor/interests/${interestId}/withdraw`, {}, ctx),
    cancelConfirmedStall: (stallId: string, payload: { reason?: string }, ctx: CallContext) =>
      post<{ success: boolean; stallNumber: string }>(`partners/vendor/stalls/${stallId}/cancel`, payload, ctx),
    createVendorAppeal: (payload: { requestedLimit: number; reason: string }, ctx: CallContext) =>
      post<ApiVendorStallAppeal>("partners/vendor/appeals", payload, ctx),
    sponsorSubmissions: (ctx: CallContext) =>
      get<{ sponsorStatus: string; offers: ApiSponsorOffer[]; giveaways: ApiSponsorGiveaway[] }>("partners/sponsor/submissions", ctx),
    createSponsorOffer: (
      payload: { title: string; offerCategory: string; description: string; estimatedValue?: string },
      ctx: CallContext
    ) => post<ApiSponsorOffer>("partners/sponsor/offers", payload, ctx),
    updateSponsorOffer: (
      id: string,
      payload: { title?: string; offerCategory?: string; description?: string; estimatedValue?: string },
      ctx: CallContext
    ) => send<ApiSponsorOffer>("PATCH", `partners/sponsor/offers/${id}`, payload, ctx),
    deleteSponsorOffer: (id: string, ctx: CallContext) =>
      request<{ success: boolean }>(`partners/sponsor/offers/${id}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    createSponsorGiveaway: (
      payload: {
        title: string;
        distributionChannel: string;
        quantity: string;
        targetAudience?: string;
        description: string;
        couponCode?: string;
      },
      ctx: CallContext
    ) => post<ApiSponsorGiveaway>("partners/sponsor/giveaways", payload, ctx),
    updateSponsorGiveaway: (
      id: string,
      payload: {
        title?: string;
        distributionChannel?: string;
        quantity?: string;
        targetAudience?: string;
        description?: string;
        couponCode?: string;
        isActive?: boolean;
      },
      ctx: CallContext
    ) => send<ApiSponsorGiveaway>("PATCH", `partners/sponsor/giveaways/${id}`, payload, ctx),
    deleteSponsorGiveaway: (id: string, ctx: CallContext) =>
      request<{ success: boolean }>(`partners/sponsor/giveaways/${id}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    /** The sponsor's deal: terms versions, messages, payment requests and checklist (opening it marks messages read). */
    sponsorDeal: (ctx: CallContext) => get<ApiSponsorDeal>("partners/sponsor/deal", ctx),
    sponsorMessage: (payload: { body: string; topic?: ApiSponsorMessageTopic; refId?: string }, ctx: CallContext) =>
      post<ApiSponsorMessage>("partners/sponsor/deal/messages", payload, ctx),
    acceptSponsorTerms: (id: string, note: string | undefined, ctx: CallContext) =>
      post<{ success: boolean; version: number; deliverablesAdded: number }>(`partners/sponsor/deal/terms/${id}/accept`, note ? { note } : {}, ctx),
    requestSponsorTermsChanges: (id: string, note: string, ctx: CallContext) =>
      post<{ success: boolean }>(`partners/sponsor/deal/terms/${id}/request-changes`, { note }, ctx),
    sponsorUpdateDeliverable: (id: string, payload: { status?: ApiSponsorDeliverableStatus; proofUrl?: string; version?: string }, ctx: CallContext) =>
      send<ApiSponsorDeliverable>("PATCH", `partners/sponsor/deal/deliverables/${id}`, payload, ctx),
    sponsorPayments: (ctx: CallContext) => get<ApiSponsorPaymentsPage>("partners/sponsor/payments", ctx),
    sponsorChecklist: (ctx: CallContext) => get<ApiSponsorDeliverable[]>("partners/sponsor/deal/checklist", ctx),
    appealSponsorItem: (kind: "offer" | "giveaway", id: string, reason: string, ctx: CallContext) =>
      post<{ success: boolean; reopened: boolean; status: string }>(`partners/sponsor/items/${kind}/${id}/appeal`, { reason }, ctx),
  },

  admin: {
    overview: (ctx: CallContext) =>
      get<ApiAdminOverview>("admin/overview", ctx),
    users: (ctx: CallContext, limit = 500) =>
      get<ApiAdminUser[]>("admin/users?limit=" + limit, ctx),
    chatReports: (query: { status?: ApiChatReportStatus; page?: number }, ctx: CallContext) => {
      const params = new URLSearchParams({ limit: "15" });
      if (query.status) params.set("status", query.status);
      if (query.page && query.page > 1) params.set("page", String(query.page));
      return get<ApiChatReportList>(`admin/chat-reports?${params.toString()}`, ctx);
    },
    resolveChatReport: (
      id: string,
      payload: { status: "RESOLVED" | "UNDER_REVIEW" | "DISMISSED"; actionTaken: ApiChatReportAction; adminNotes?: string },
      ctx: CallContext,
    ) => send<{ id: string }>("PATCH", `admin/chat-reports/${id}/resolve`, payload, ctx),
    communities: (query: { filter?: ApiAdminCommunityFilter; q?: string; page?: number }, ctx: CallContext) => {
      const params = new URLSearchParams();
      if (query.filter && query.filter !== "all") params.set("filter", query.filter);
      if (query.q) params.set("q", query.q);
      if (query.page && query.page > 1) params.set("page", String(query.page));
      const qs = params.toString();
      return get<ApiAdminCommunityList>(`admin/communities${qs ? `?${qs}` : ""}`, ctx);
    },
    /** Open items in every appeal queue (the admin Appeals section). */
    appealsSummary: (ctx: CallContext) => get<ApiAppealsSummary>("admin/appeals/summary", ctx),
    sidebarCounts: (ctx: CallContext) => get<ApiAdminSidebarCounts>("admin/sidebar-counts", ctx),
    communityQuotaAppeals: (status: "pending" | "all", ctx: CallContext) =>
      get<ApiAdminQuotaAppealList>(`admin/communities/quota-appeals?status=${status}`, ctx),
    reviewCommunityQuota: (userId: string, payload: { decision: "approve" | "reject"; approvedLimit?: number; note?: string }, ctx: CallContext) =>
      post<{ userId: string; status: string; max: number }>(`admin/communities/quota-appeals/${userId}/review`, payload, ctx),
    reviewCommunityLimit: (id: string, payload: { decision: "approve" | "reject"; approvedLimit?: number; note?: string }, ctx: CallContext) =>
      post<{ id: string; status: string; maxMembers: number }>(`admin/communities/${id}/limit-appeal/review`, payload, ctx),
    freezeCommunity: (id: string, reason: string, ctx: CallContext) => post<{ id: string; frozen: boolean }>(`admin/communities/${id}/freeze`, { reason }, ctx),
    unfreezeCommunity: (id: string, ctx: CallContext) => post<{ id: string; frozen: boolean }>(`admin/communities/${id}/unfreeze`, {}, ctx),
    deleteCommunity: (id: string, reason: string, ctx: CallContext) => post<{ id: string; deleted: boolean }>(`admin/communities/${id}/delete`, { reason }, ctx),
    createUser: (
      payload: {
        firstName: string;
        lastName: string;
        email: string;
        phone?: string;
        password: string;
        role?: string;
        designation?: string;
      },
      ctx: CallContext,
    ) => send<ApiAdminUser>("POST", "admin/users", payload, ctx),
    updateUser: (
      userId: string,
      payload: {
        firstName?: string;
        lastName?: string;
        email?: string;
        phone?: string;
        role?: string;
        status?: string;
      },
      ctx: CallContext,
    ) => send<ApiAdminUser>("PATCH", `admin/users/${userId}`, payload, ctx),
    deleteUser: (userId: string, ctx: CallContext) =>
      request<{ success: boolean }>(`admin/users/${userId}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    setUserStatus: (userId: string, status: "ACTIVE" | "SUSPENDED", ctx: CallContext) =>
      send<{ id: string; status: string }>("PATCH", `admin/users/${userId}/status`, { status }, ctx),
    runners: (ctx: CallContext, limit = 200) =>
      get<{ total: number; count: number; runners: ApiRunnerRegistration[] }>(`runners?limit=${limit}`, ctx),
    allotBib: (registrationNumber: string, payload: { bibNumber: string }, ctx: CallContext) =>
      send<ApiRunnerRegistration>("PATCH", `runners/${encodeURIComponent(registrationNumber)}/bib`, payload, ctx),
    bulkAllotBibs: (
      items: Array<{ registrationNumber: string; bibNumber: string }>,
      ctx: CallContext
    ) =>
      post<{
        updatedCount: number;
        skippedCount: number;
        assignments: Array<{ registrationNumber: string; bibNumber: string }>;
        skipped: Array<{ registrationNumber: string; reason: string }>;
      }>("runners/bibs/bulk-allot", { items }, ctx),
    markKitCollected: (registrationNumber: string, collectedBy: string, ctx: CallContext) =>
      post<ApiRunnerRegistration>(`runners/${encodeURIComponent(registrationNumber)}/kit-collected`, { collectedBy }, ctx),
    undoKitCollected: (registrationNumber: string, ctx: CallContext) =>
      request<ApiRunnerRegistration>(`runners/${encodeURIComponent(registrationNumber)}/kit-collected`, {
        method: "DELETE",
        headers: contextHeaders(ctx),
        cache: "no-store",
      }),
    volunteers: (ctx: CallContext, limit = 200) =>
      get<ApiAdminVolunteerList>(`volunteers?limit=${limit}`, ctx),
    volunteerList: (
      query: { q?: string; status?: string; stationId?: string; raceCategoryId?: string; view?: string; limit?: number; offset?: number },
      ctx: CallContext
    ) => {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "") qs.set(k, String(v));
      return get<ApiAdminVolunteerList>(`volunteers${qs.size ? `?${qs}` : ""}`, ctx);
    },
    approveVolunteer: (id: string, ctx: CallContext, version?: string) =>
      post<ApiVolunteer>(`volunteers/${id}/approve`, version ? { version } : {}, ctx),
    rejectVolunteer: (id: string, ctx: CallContext, note?: string, version?: string) =>
      post<ApiVolunteer>(`volunteers/${id}/reject`, { ...(note ? { note } : {}), ...(version ? { version } : {}) }, ctx),
    volunteer: (id: string, ctx: CallContext) => get<ApiAdminVolunteerDetail>(`admin/volunteers/${id}`, ctx),
    updateVolunteer: (id: string, payload: ApiVolunteerSelfEdit & { version?: string }, ctx: CallContext) =>
      send<ApiVolunteer>("PATCH", `admin/volunteers/${id}`, payload, ctx),
    volunteerMessage: (id: string, payload: { body: string; internal?: boolean; topic?: string }, ctx: CallContext) =>
      post<ApiVolunteerMessage>(`admin/volunteers/${id}/messages`, payload, ctx),
    createVolunteerShift: (id: string, payload: ApiVolunteerShiftInput, ctx: CallContext) =>
      post<ApiVolunteerShift>(`admin/volunteers/${id}/shifts`, payload, ctx),
    bulkVolunteerShifts: (payload: ApiVolunteerShiftInput & { volunteerIds: string[] }, ctx: CallContext) =>
      post<{ placed: number; failed: number; results: { volunteerId: string; ok: boolean; error?: string }[] }>("admin/volunteers/shifts/bulk", payload, ctx),
    updateVolunteerShift: (shiftId: string, payload: Partial<ApiVolunteerShiftInput> & { version?: string }, ctx: CallContext) =>
      send<ApiVolunteerShift>("PATCH", `admin/volunteers/shifts/${shiftId}`, payload, ctx),
    cancelVolunteerShift: (shiftId: string, payload: { reason: string; version?: string }, ctx: CallContext) =>
      post<{ cancelled: boolean }>(`admin/volunteers/shifts/${shiftId}/cancel`, payload, ctx),
    noShowVolunteerShift: (shiftId: string, version: string | undefined, ctx: CallContext) =>
      post<{ noShow: boolean }>(`admin/volunteers/shifts/${shiftId}/no-show`, version ? { version } : {}, ctx),
    volunteerCheckIn: (id: string, payload: { shiftId?: string; note?: string }, ctx: CallContext) =>
      post<ApiAttendance>(`admin/volunteers/${id}/check-in`, payload, ctx),
    volunteerCheckOut: (attendanceId: string, ctx: CallContext) =>
      post<{ checkedOut: boolean }>(`admin/volunteers/attendance/${attendanceId}/check-out`, {}, ctx),
    correctVolunteerAttendance: (attendanceId: string, payload: { checkInAt?: string; checkOutAt?: string; note?: string; version?: string }, ctx: CallContext) =>
      send<ApiAttendance>("PATCH", `admin/volunteers/attendance/${attendanceId}`, payload, ctx),
    volunteerRoster: (query: { day?: string; stationId?: string; raceCategoryId?: string }, ctx: CallContext) => {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) if (v) qs.set(k, v);
      return get<ApiVolunteerRoster>(`admin/volunteers/roster${qs.size ? `?${qs}` : ""}`, ctx);
    },
    volunteerStations: (ctx: CallContext) =>
      get<{ stations: ApiVolunteerStation[]; races: ApiRaceOption[]; supervisors?: ApiVolunteerSupervisor[]; shiftTemplates?: ApiVolunteerShiftTemplate[] }>("admin/volunteers/stations", ctx),
    createVolunteerStation: (payload: ApiVolunteerStationInput, ctx: CallContext) =>
      post<ApiVolunteerStation>("admin/volunteers/stations", payload, ctx),
    updateVolunteerStation: (stationId: string, payload: Partial<ApiVolunteerStationInput> & { version?: string }, ctx: CallContext) =>
      send<ApiVolunteerStation>("PATCH", `admin/volunteers/stations/${stationId}`, payload, ctx),
    deleteVolunteerStation: (stationId: string, ctx: CallContext) =>
      request<{ deleted: boolean; cancelledShifts?: number }>(`admin/volunteers/stations/${stationId}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    volunteerSupervisors: (ctx: CallContext) => get<ApiVolunteerSupervisor[]>("admin/volunteers/supervisors", ctx),
    createVolunteerSupervisor: (payload: ApiVolunteerSupervisorInput, ctx: CallContext) =>
      post<ApiVolunteerSupervisor>("admin/volunteers/supervisors", payload, ctx),
    updateVolunteerSupervisor: (id: string, payload: Partial<ApiVolunteerSupervisorInput>, ctx: CallContext) =>
      send<ApiVolunteerSupervisor>("PATCH", `admin/volunteers/supervisors/${id}`, payload, ctx),
    deleteVolunteerSupervisor: (id: string, ctx: CallContext) =>
      request<{ deleted: boolean }>(`admin/volunteers/supervisors/${id}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    volunteerShiftTemplates: (ctx: CallContext) => get<ApiVolunteerShiftTemplate[]>("admin/volunteers/shift-templates", ctx),
    createVolunteerShiftTemplate: (payload: ApiVolunteerShiftTemplateInput, ctx: CallContext) =>
      post<ApiVolunteerShiftTemplate>("admin/volunteers/shift-templates", payload, ctx),
    updateVolunteerShiftTemplate: (id: string, payload: Partial<ApiVolunteerShiftTemplateInput>, ctx: CallContext) =>
      send<ApiVolunteerShiftTemplate>("PATCH", `admin/volunteers/shift-templates/${id}`, payload, ctx),
    deleteVolunteerShiftTemplate: (id: string, ctx: CallContext) =>
      request<{ deleted: boolean }>(`admin/volunteers/shift-templates/${id}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    volunteerTasks: (query: { status?: string; stationId?: string; volunteerId?: string }, ctx: CallContext) => {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) if (v) qs.set(k, v);
      return get<ApiVolunteerTask[]>(`admin/volunteers/tasks${qs.size ? `?${qs}` : ""}`, ctx);
    },
    createVolunteerTask: (payload: ApiVolunteerTaskInput, ctx: CallContext) =>
      post<ApiVolunteerTask>("admin/volunteers/tasks", payload, ctx),
    updateVolunteerTask: (id: string, payload: Partial<ApiVolunteerTaskInput> & { status?: string; completionNote?: string | null }, ctx: CallContext) =>
      send<ApiVolunteerTask>("PATCH", `admin/volunteers/tasks/${id}`, payload, ctx),
    setVolunteerTaskDone: (id: string, done: boolean, ctx: CallContext, note?: string, volunteerId?: string) =>
      send<ApiVolunteerTask>("PATCH", `admin/volunteers/tasks/${id}/status`, { done, note, ...(volunteerId ? { volunteerId } : {}) }, ctx),
    deleteVolunteerShift: (shiftId: string, ctx: CallContext) =>
      request<{ deleted: boolean }>(`admin/volunteers/shifts/${shiftId}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    volunteerAttendance: (query: ApiAttendanceQuery, ctx: CallContext) => {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "" && v !== null) qs.set(k, String(v));
      return get<ApiAttendanceRegister>(`admin/volunteer-attendance${qs.size ? `?${qs}` : ""}`, ctx);
    },
    volunteerAttendanceExport: (query: ApiAttendanceQuery, ctx: CallContext) => {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "" && v !== null && k !== "page") qs.set(k, String(v));
      return get<ApiAttendanceExport>(`admin/volunteer-attendance/export${qs.size ? `?${qs}` : ""}`, ctx);
    },
    volunteerAttendanceCalendar: (volunteerId: string, month: string | undefined, ctx: CallContext) =>
      get<ApiAttendanceCalendar>(`admin/volunteer-attendance/volunteers/${volunteerId}${month ? `?month=${encodeURIComponent(month)}` : ""}`, ctx),
    volunteerAttendanceRequests: (status: string | undefined, ctx: CallContext) =>
      get<ApiAttendanceRequest[]>(`admin/volunteer-attendance/requests${status ? `?status=${encodeURIComponent(status)}` : ""}`, ctx),
    approveVolunteerAttendanceRequest: (id: string, payload: { checkInAt?: string; checkOutAt?: string; note?: string }, ctx: CallContext) =>
      post<{ approved: boolean }>(`admin/volunteer-attendance/requests/${id}/approve`, payload, ctx),
    rejectVolunteerAttendanceRequest: (id: string, note: string, ctx: CallContext) =>
      post<{ rejected: boolean }>(`admin/volunteer-attendance/requests/${id}/reject`, { note }, ctx),
    recordVolunteerAttendance: (payload: { volunteerId: string; shiftId?: string; checkInAt: string; checkOutAt?: string; note?: string }, ctx: CallContext) =>
      post<{ id: string }>("admin/volunteer-attendance/record", payload, ctx),
    verifyVolunteerBadge: (code: string, ctx: CallContext) => post<ApiBadgeCheck>("admin/volunteer-attendance/badge/verify", { code }, ctx),
    deleteVolunteerTask: (id: string, ctx: CallContext) =>
      request<{ deleted: boolean }>(`admin/volunteers/tasks/${id}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    announceVolunteers: (payload: { title: string; body: string; stationId?: string; raceCategoryId?: string; role?: string }, ctx: CallContext) =>
      post<{ sent: number; audience: string }>("admin/volunteers/announce", payload, ctx),
    volunteerAppeals: (ctx: CallContext) => get<ApiAdminVolunteerAppeal[]>("admin/volunteer-appeals", ctx),
    reviewVolunteerAppeal: (id: string, payload: { decision: "approve" | "reject"; note?: string }, ctx: CallContext) =>
      post(`admin/volunteer-appeals/${id}/review`, payload, ctx),
    influencers: (ctx: CallContext, limit = 200) =>
      get<{ total: number; count: number; influencers: ApiAdminInfluencer[] }>(`admin/influencers?limit=${limit}`, ctx),
    influencer: (id: string, ctx: CallContext) => get<ApiAdminInfluencerDetail>(`admin/influencers/${id}`, ctx),
    influencerSignups: (id: string, ctx: CallContext) => get<ApiReferralSignup[]>(`admin/influencers/${id}/signups`, ctx),
    createInfluencer: (payload: { account: unknown; registration: unknown }, ctx: CallContext) => post<{ id: string }>("admin/influencers", payload, ctx),
    updateInfluencer: (id: string, payload: Partial<ApiInfluencerProfileInput> & { adminNotes?: string }, ctx: CallContext) =>
      send<{ success: boolean }>("PATCH", `admin/influencers/${id}`, payload, ctx),
    deleteInfluencer: (id: string, ctx: CallContext) => remove<{ deleted: boolean }>(`admin/influencers/${id}`, ctx),
    addInfluencerAccount: (id: string, payload: ApiSocialAccountInput, ctx: CallContext) =>
      post<ApiSocialAccount>(`admin/influencers/${id}/social-accounts`, payload, ctx),
    updateInfluencerAccount: (id: string, accountId: string, payload: Partial<ApiSocialAccountInput> & { checked?: boolean }, ctx: CallContext) =>
      send<ApiSocialAccount>("PATCH", `admin/influencers/${id}/social-accounts/${accountId}`, payload, ctx),
    deleteInfluencerAccount: (id: string, accountId: string, ctx: CallContext) =>
      remove<{ deleted: boolean }>(`admin/influencers/${id}/social-accounts/${accountId}`, ctx),
    refreshInfluencerAccount: (id: string, accountId: string, ctx: CallContext) =>
      post<ApiSocialAccount>(`admin/influencers/${id}/social-accounts/${accountId}/refresh`, {}, ctx),
    setReferralAccess: (id: string, payload: { enabled?: boolean; maxLinks?: number }, ctx: CallContext) =>
      send<{ success: boolean }>("PATCH", `admin/influencers/${id}/referral-access`, payload, ctx),
    createReferralLink: (id: string, payload: ApiReferralLinkInput, ctx: CallContext) =>
      post<{ id: string; code: string }>(`admin/influencers/${id}/referral-links`, payload, ctx),
    updateReferralLink: (linkId: string, payload: ApiReferralLinkUpdate, ctx: CallContext) =>
      send<{ id: string }>("PATCH", `admin/influencers/referral-links/${linkId}`, payload, ctx),
    deleteReferralLink: (linkId: string, ctx: CallContext) => remove<{ deleted: boolean }>(`admin/influencers/referral-links/${linkId}`, ctx),
    updateInfluencerPayment: (id: string, paymentId: string, payload: Partial<ApiRecordPaymentInput>, ctx: CallContext) =>
      send<ApiInfluencerPayment>("PATCH", `admin/influencers/${id}/payments/${paymentId}`, payload, ctx),
    recordInfluencerPayment: (id: string, payload: ApiRecordPaymentInput, ctx: CallContext) => post<ApiInfluencerPayment>(`admin/influencers/${id}/payments`, payload, ctx),
    cancelInfluencerPayment: (id: string, paymentId: string, reason: string, ctx: CallContext) =>
      post<{ success: boolean }>(`admin/influencers/${id}/payments/${paymentId}/cancel`, { reason }, ctx),
    reviewInfluencer: (id: string, decision: ApiInfluencerDecision, reason: string | undefined, ctx: CallContext) =>
      post(`admin/influencers/${id}/review`, { decision, reason }, ctx),
    incidents: (ctx: CallContext) => get<Array<ApiIncident & { volunteer?: { assignedStation: string | null; user?: { firstName: string; lastName: string; phone: string | null } } }>>("incidents", ctx),
    updateIncident: (id: string, payload: { status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED"; resolutionNote?: string; version?: string }, ctx: CallContext) =>
      send<ApiIncident>("PATCH", `incidents/${id}`, payload, ctx),
    quotaAppeals: (ctx: CallContext) => get<ApiQuotaAppeal[]>("admin/quota-appeals", ctx),
    groupRunners: (orgUserId: string, ctx: CallContext) =>
      get<ApiAdminGroupRunnersResponse>(`admin/groups/${encodeURIComponent(orgUserId)}/runners`, ctx),
    updateGroupQuota: (orgUserId: string, maxRunnerQuota: number, ctx: CallContext) =>
      send<{ userId: string; maxRunnerQuota: number }>("PATCH", `admin/groups/${encodeURIComponent(orgUserId)}/quota`, { maxRunnerQuota }, ctx),
    updateGroupStatus: (orgUserId: string, status: "ACTIVE" | "SUSPENDED", ctx: CallContext, reason?: string) =>
      send<{ userId: string; status: string }>("PATCH", `admin/groups/${encodeURIComponent(orgUserId)}/status`, { status, reason }, ctx),
    reviewQuotaAppeal: (
      type: "team" | "corporate" | "school",
      id: string,
      payload: { decision: "approve" | "reject"; approvedQuota?: number },
      ctx: CallContext
    ) => post(`admin/quota-appeals/${type}/${id}/review`, payload, ctx),
    runnerAppeals: (ctx: CallContext) => get<ApiAdminRunnerAppeal[]>("admin/runner-appeals", ctx),
    reviewRunnerAppeal: (
      id: string,
      payload: { decision: "approve" | "reject"; hoursValid?: number; note?: string },
      ctx: CallContext
    ) => post(`admin/runner-appeals/${id}/review`, payload, ctx),
    deleteRunnerAppeal: (id: string, ctx: CallContext) =>
      request<{ deleted: boolean; id: string }>(`admin/runner-appeals/${id}`, {
        method: "DELETE",
        headers: contextHeaders(ctx),
      }),
    sponsorSubmissions: (ctx: CallContext) => get<ApiAdminSponsorSubmissions>("admin/sponsor-submissions", ctx),
    reviewSponsorOffer: (
      id: string,
      payload: { decision: "approve" | "discuss" | "reject"; note?: string; version?: string },
      ctx: CallContext
    ) => post(`admin/sponsor-offers/${id}/review`, payload, ctx),
    deleteSponsorOffer: (id: string, ctx: CallContext) =>
      request<{ success: boolean }>(`admin/sponsor-offers/${id}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    reviewSponsorGiveaway: (
      id: string,
      payload: { decision: "approve" | "discuss" | "reject"; note?: string; isActive?: boolean; version?: string },
      ctx: CallContext
    ) => post(`admin/sponsor-giveaways/${id}/review`, payload, ctx),
    deleteSponsorGiveaway: (id: string, ctx: CallContext) =>
      request<{ success: boolean }>(`admin/sponsor-giveaways/${id}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    applications: (ctx: CallContext) => get<ApiAdminApplications>("admin/applications", ctx),
    reviewApplication: (
      type: "corporate" | "school" | "sponsor" | "vendor" | "tourism",
      id: string,
      decision: "approve" | "reject" | "discuss",
      ctx: CallContext,
      note?: string,
    ) => post(`admin/applications/${type}/${id}/review`, note ? { decision, note } : { decision }, ctx),
    /** Sponsor deals: list, one deal, messages, terms, payment requests and checklist. */
    sponsorDeals: (ctx: CallContext) => get<ApiAdminSponsorDealRow[]>("admin/sponsors/deals", ctx),
    sponsorDeal: (id: string, ctx: CallContext) => get<ApiAdminSponsorDeal>(`admin/sponsors/${id}/deal`, ctx),
    sponsorMessage: (id: string, payload: { body: string; internal?: boolean; topic?: ApiSponsorMessageTopic; refId?: string }, ctx: CallContext) =>
      post<ApiSponsorMessage>(`admin/sponsors/${id}/messages`, payload, ctx),
    sendSponsorTerms: (id: string, payload: { tier: string; amountInr: number; inclusions: string; paymentTerms?: string }, ctx: CallContext) =>
      post<ApiSponsorTerms>(`admin/sponsors/${id}/terms`, payload, ctx),
    withdrawSponsorTerms: (termsId: string, ctx: CallContext) => post<{ success: boolean }>(`admin/sponsors/terms/${termsId}/withdraw`, {}, ctx),
    sponsorPayments: (ctx: CallContext) => get<ApiAdminSponsorPayment[]>("admin/sponsors/payments", ctx),
    releaseSponsorPayment: (id: string, payload: { title: string; amountInr: number; dueDate?: string; note?: string }, ctx: CallContext) =>
      post<ApiSponsorPayment>(`admin/sponsors/${id}/payments`, payload, ctx),
    updateSponsorPayment: (
      paymentId: string,
      payload: { title?: string; amountInr?: number; dueDate?: string; note?: string; version?: string },
      ctx: CallContext,
    ) => send<ApiSponsorPayment>("PATCH", `admin/sponsors/payments/${paymentId}`, payload, ctx),
    cancelSponsorPayment: (paymentId: string, payload: { reason: string; version?: string }, ctx: CallContext) =>
      post<ApiSponsorPayment>(`admin/sponsors/payments/${paymentId}/cancel`, payload, ctx),
    createSponsorDeliverable: (id: string, payload: ApiSponsorDeliverableInput, ctx: CallContext) =>
      post<ApiSponsorDeliverable>(`admin/sponsors/${id}/deliverables`, payload, ctx),
    updateSponsorDeliverable: (itemId: string, payload: Partial<ApiSponsorDeliverableInput> & { version?: string }, ctx: CallContext) =>
      send<ApiSponsorDeliverable>("PATCH", `admin/sponsors/deliverables/${itemId}`, payload, ctx),
    deleteSponsorDeliverable: (itemId: string, ctx: CallContext) =>
      request<{ success: boolean }>(`admin/sponsors/deliverables/${itemId}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    allocateVendorStall: (
      id: string,
      payload: { stallNumber: string; expoZone?: string | null; fee?: number; moveInSlot?: string | null; adminNotes?: string | null },
      ctx: CallContext
    ) => send("PATCH", `admin/vendors/${id}/stall`, payload, ctx),
    vendorCompliance: (id: string, payload: { verified: boolean; note?: string }, ctx: CallContext) =>
      send("PATCH", `admin/vendors/${id}/compliance`, payload, ctx),
    unassignStall: (id: string, payload: { refund: boolean; reason?: string }, ctx: CallContext) =>
      post<{ success: boolean; stallNumber: string | null; refundsFlagged: number }>(`admin/stalls/${id}/unassign`, payload, ctx),
    stallOrders: (ctx: CallContext) => get<ApiAdminStallOrder[]>("admin/stall-orders", ctx),
    refundStallOrder: (id: string, payload: { reference: string; note?: string }, ctx: CallContext) =>
      send("PATCH", `admin/stall-orders/${id}/refund`, payload, ctx),
    stalls: (ctx: CallContext) => get<ApiExpoStall[]>("admin/stalls", ctx),
    vendor: (id: string, ctx: CallContext) => get<ApiAdminVendorDetail>(`admin/vendors/${id}`, ctx),
    reviewVendorProducts: (
      id: string,
      payload: { decision: "APPROVE" | "CHANGES" | "REJECT"; note?: string; items?: Array<{ id: string; status: "APPROVED" | "REJECTED"; note?: string }>; version?: string },
      ctx: CallContext
    ) => post<{ status: string; approved: number; rejected: number }>(`admin/vendors/${id}/products/review`, payload, ctx),
    vendorMessage: (id: string, payload: { body: string; internal?: boolean }, ctx: CallContext) =>
      post<ApiVendorMessage>(`admin/vendors/${id}/messages`, payload, ctx),
    stallInterests: (ctx: CallContext, stallId?: string) =>
      get<ApiStallInterest[]>(stallId ? `admin/stall-interests?stallId=${encodeURIComponent(stallId)}` : "admin/stall-interests", ctx),
    reviewStallInterest: (id: string, payload: { decision: "APPROVE" | "CHANGES" | "REJECT"; note?: string }, ctx: CallContext) =>
      post<ApiStallInterest>(`admin/stall-interests/${id}/review`, payload, ctx),
    vendorAppeals: (ctx: CallContext) => get<ApiVendorStallAppeal[]>("admin/vendor-appeals", ctx),
    reviewVendorAppeal: (id: string, payload: { decision: "APPROVE" | "REJECT"; approvedLimit?: number; note?: string }, ctx: CallContext) =>
      post<ApiVendorStallAppeal>(`admin/vendor-appeals/${id}/review`, payload, ctx),
    requestVendorDocument: (vendorId: string, payload: { title: string; description?: string }, ctx: CallContext) =>
      post<ApiVendorDocumentRequest>(`admin/vendors/${vendorId}/document-requests`, payload, ctx),
    reviewVendorDocument: (requestId: string, payload: { decision: "VERIFY" | "REJECT"; note?: string }, ctx: CallContext) =>
      post<ApiVendorDocumentRequest>(`admin/document-requests/${requestId}/review`, payload, ctx),
    moveVendorStall: (vendorId: string, fromStallId: string, payload: { targetStallId: string; reason?: string }, ctx: CallContext) =>
      post<{ success: boolean; fromStallNumber: string; toStallNumber: string }>(`admin/vendors/${vendorId}/stalls/${fromStallId}/move`, payload, ctx),
    setVendorStallLimit: (vendorId: string, payload: { maxStallLimit: number; note?: string }, ctx: CallContext) =>
      send<{ success: boolean; maxStallLimit: number }>("PATCH", `admin/vendors/${vendorId}/stall-limit`, payload, ctx),
    updateStall: (
      id: string,
      payload: {
        stallNumber?: string;
        expoZone?: string;
        stallSize?: string;
        allowedCategory?: string | null;
        raceCategoryId?: string | null;
        fee?: number;
        gstNote?: string | null;
        powerFee?: number | null;
        moveInSlot?: string | null;
        notes?: string | null;
        mapsLink?: string | null;
        latitude?: number | null;
        longitude?: number | null;
        version?: string;
      },
      ctx: CallContext
    ) => send<ApiExpoStall>("PATCH", `admin/stalls/${id}`, payload, ctx),
    releaseStalls: (
      payload: {
        stallNumbers: string[];
        expoZone: string;
        stallSize: string;
        allowedCategory?: string | null;
        raceCategoryId?: string | null;
        fee: number;
        gstNote?: string | null;
        powerFee?: number | null;
        moveInSlot?: string | null;
        notes?: string | null;
        mapsLink?: string | null;
        latitude?: number | null;
        longitude?: number | null;
      },
      ctx: CallContext
    ) => post<{ success: boolean; createdCount: number; createdNumbers: string[]; skippedNumbers: string[] }>("admin/stalls/release", payload, ctx),
    updateStallStatus: (id: string, status: "AVAILABLE" | "DISABLED", ctx: CallContext) =>
      send<ApiExpoStall>("PATCH", `admin/stalls/${id}/status`, { status }, ctx),
    deleteStall: (id: string, ctx: CallContext) =>
      request<{ success: boolean }>(`admin/stalls/${id}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    events: (ctx: CallContext) => get<ApiEventCategoryConfig[]>("admin/events", ctx),
    upsertEvent: (payload: Omit<ApiEventCategoryConfig, "id"> & { id?: string }, ctx: CallContext) =>
      post<ApiEventCategoryConfig>("admin/events", payload, ctx),
    deleteEvent: (id: string, ctx: CallContext) =>
      request<{ success: boolean; id: string; distance: string }>(`admin/events/${id}`, { method: "DELETE", headers: contextHeaders(ctx) }),
    /** A race category's course map (route + points) for the route editor. */
    eventRoute: (id: string, ctx: CallContext) => get<ApiRaceRoute>(`admin/events/${id}/route`, ctx),
    /** Upload a route (simplified GPX track) and/or replace its points. `version` = routeUpdatedAt the editor loaded. */
    saveEventRoute: (
      id: string,
      payload: { path?: LatLng[]; fileName?: string; points?: Array<{ id?: string; type: string; name: string; lat: number; lng: number }>; version?: string | null },
      ctx: CallContext,
    ) => send<ApiRaceRoute>("PUT", `admin/events/${id}/route`, payload, ctx),
    deleteEventRoute: (id: string, ctx: CallContext) =>
      request<{ success: boolean }>(`admin/events/${id}/route`, { method: "DELETE", headers: contextHeaders(ctx) }),
    payments: (ctx: CallContext, limit = 100) => get<ApiPaymentTransaction[]>(`admin/payments?limit=${limit}`, ctx),
    /** Aggregated payment analytics for a preset range or a from/to pair (see lib/admin/analyticsRange). */
    paymentAnalytics: (ctx: CallContext, query: AnalyticsRangeQuery = {}) => {
      const qs = new URLSearchParams(
        Object.entries(query).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
      ).toString();
      return get<ApiPaymentAnalytics>(`admin/payments/analytics${qs ? `?${qs}` : ""}`, ctx);
    },
    createPayment: (payload: Record<string, unknown>, ctx: CallContext) =>
      post<ApiPaymentTransaction>("admin/payments", payload, ctx),
    updatePaymentStatus: (id: string, status: "CAPTURED" | "PENDING" | "REFUNDED", ctx: CallContext) =>
      send<ApiPaymentTransaction>("PATCH", `admin/payments/${id}/status`, { status }, ctx),
    cms: (ctx: CallContext) => get<ApiCmsBlock[]>("admin/cms", ctx),
    upsertCms: (payload: { slug: string; title: string; section: string; content: string; isPublished: boolean }, ctx: CallContext) =>
      post<ApiCmsBlock>("admin/cms", payload, ctx),
    notifications: (ctx: CallContext) => get<ApiNotificationCampaign[]>("admin/notifications", ctx),
    createNotification: (payload: { title: string; channel: string; audience: string; message: string; sendNow?: boolean }, ctx: CallContext) =>
      post<ApiNotificationCampaign>("admin/notifications", payload, ctx),
    sendNotification: (id: string, ctx: CallContext) =>
      post<ApiNotificationCampaign>(`admin/notifications/${encodeURIComponent(id)}/send`, {}, ctx),
    notificationFeed: (ctx: CallContext, limit = 50) =>
      get<ApiNotificationFeed>(`notifications/admin-feed?limit=${limit}`, ctx),
    markAdminFeedReadAll: (ctx: CallContext) =>
      send<{ updated: number }>("PATCH", "notifications/admin-feed/read-all", {}, ctx),
    support: (ctx: CallContext) => get<ApiSupportTicket[]>("admin/support", ctx),
    createSupport: (payload: { requesterName: string; requesterEmail: string; category: string; subject: string; message: string; priority?: string }, ctx: CallContext) =>
      post<ApiSupportTicket>("admin/support", payload, ctx),
    updateSupport: (id: string, payload: { status: string; assignedTo?: string; resolutionNote?: string }, ctx: CallContext) =>
      send<ApiSupportTicket>("PATCH", `admin/support/${id}`, payload, ctx),
    permissions: (ctx: CallContext) => get<ApiAdminPermissionProfile[]>("admin/permissions", ctx),
    updatePermissions: (id: string, payload: Record<string, unknown>, ctx: CallContext) =>
      send<ApiAdminPermissionProfile>("PATCH", `admin/permissions/${id}`, payload, ctx),
    auditLogs: (ctx: CallContext, limit = 100) => get<ApiAuditLog[]>(`admin/audit-logs?limit=${limit}`, ctx),
    settings: (ctx: CallContext) => get<ApiPlatformSetting[]>("admin/settings", ctx),
    upsertSetting: (payload: { key: string; value: string; category?: string; description?: string }, ctx: CallContext) =>
      post<ApiPlatformSetting>("admin/settings", payload, ctx),
  },

  /** Published results, photos, videos and press for the public site (cached 60 s; admin changes refresh at once). */
  content: {
    event: () => publicGet<PublishedEventInfo>("content/event"),
    media: () => publicGet<ApiMediaHighlights>("content/media"),
    results: () => publicGet<ApiResultsHighlights>("content/results"),
    albums: (section: ApiGallerySection, page = 1) => publicGet<ApiPaged<ApiPublicAlbum>>(`content/albums?section=${section}&page=${page}`),
    album: (slug: string) => publicGet<ApiPublicAlbumDetail>(`content/albums/${encodeURIComponent(slug)}`),
    videos: (section: ApiGallerySection, page = 1) => publicGet<ApiPaged<ApiPublicMediaItem>>(`content/videos?section=${section}&page=${page}`),
    photosByBib: (bib: string) => publicGet<{ bib: string; items: Array<ApiPublicMediaItem & { album: { slug: string; title: string } | null }> }>(`content/photos/by-bib/${encodeURIComponent(bib)}`),
    pressKit: () => publicGet<{ items: ApiPublicMediaItem[] }>("content/press-kit"),
    pressList: (page = 1) => publicGet<ApiPaged<ApiPublicPressSummary>>(`content/press?page=${page}`),
    press: (slug: string) => publicGet<ApiPublicPressRelease>(`content/press/${encodeURIComponent(slug)}`),
    leaderboard: (distance: string, query: { gender?: "M" | "F"; ageCategory?: string; q?: string; page?: number } = {}) => {
      const params = new URLSearchParams();
      if (query.gender) params.set("gender", query.gender);
      if (query.ageCategory) params.set("ageCategory", query.ageCategory);
      if (query.q) params.set("q", query.q);
      if (query.page && query.page > 1) params.set("page", String(query.page));
      const qs = params.toString();
      return publicGet<ApiLeaderboard>(`content/results/${encodeURIComponent(distance)}${qs ? `?${qs}` : ""}`);
    },
    searchResults: (q: string) => publicGet<{ q: string; results: ApiPublicResult[] }>(`content/results/search?q=${encodeURIComponent(q)}`),
    result: (id: string) => publicGet<ApiPublicResultDetail>(`content/results/entry/${encodeURIComponent(id)}`),
  },

  /** Staff publishing for /results and /media (Super Admin; the API checks the role on every call). */
  adminContent: {
    races: (ctx: CallContext) => get<ApiResultRace[]>("admin/content/results/races", ctx),
    results: (raceId: string, query: { q?: string; status?: string; page?: number }, ctx: CallContext) => {
      const params = new URLSearchParams();
      if (query.q) params.set("q", query.q);
      if (query.status) params.set("status", query.status);
      if (query.page && query.page > 1) params.set("page", String(query.page));
      const qs = params.toString();
      return get<ApiAdminResultList>(`admin/content/results/races/${raceId}${qs ? `?${qs}` : ""}`, ctx);
    },
    importResults: (raceId: string, payload: { rows: ApiResultImportRow[]; dryRun?: boolean; calculateRanks?: boolean }, ctx: CallContext) =>
      request<ApiResultImportOutcome>(`admin/content/results/races/${raceId}/import`, {
        method: "POST",
        headers: contextHeaders(ctx),
        body: JSON.stringify(payload),
        cache: "no-store",
        signal: AbortSignal.timeout(120_000),
      }),
    recalculateRanks: (raceId: string, ctx: CallContext) => post<{ updated: number; ranked: number }>(`admin/content/results/races/${raceId}/ranks`, {}, ctx),
    releaseResults: (raceId: string, payload: { action: "publish" | "unpublish"; note?: string | null; notifyRunners?: boolean }, ctx: CallContext) =>
      post<{ status: string }>(`admin/content/results/races/${raceId}/release`, payload, ctx),
    saveResult: (registrationNumber: string, payload: ApiResultEntryInput, ctx: CallContext) =>
      send<{ id: string }>("PUT", `admin/content/results/entries/${encodeURIComponent(registrationNumber)}`, payload, ctx),
    deleteResult: (registrationNumber: string, ctx: CallContext) =>
      request<{ success: boolean }>(`admin/content/results/entries/${encodeURIComponent(registrationNumber)}`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),

    albums: (ctx: CallContext, section?: ApiGallerySection) => get<ApiAdminAlbum[]>(`admin/content/albums${section ? `?section=${section}` : ""}`, ctx),
    album: (id: string, ctx: CallContext) => get<ApiAdminAlbumDetail>(`admin/content/albums/${id}`, ctx),
    createAlbum: (payload: ApiAlbumInput, ctx: CallContext) => post<{ id: string; slug: string }>("admin/content/albums", payload, ctx),
    updateAlbum: (id: string, payload: Partial<ApiAlbumInput> & { slug?: string; coverItemId?: string | null }, ctx: CallContext) =>
      send<{ id: string }>("PATCH", `admin/content/albums/${id}`, payload, ctx),
    albumStatus: (id: string, status: ApiContentStatus, ctx: CallContext) => post<{ id: string }>(`admin/content/albums/${id}/status`, { status }, ctx),
    deleteAlbum: (id: string, ctx: CallContext) => request<{ success: boolean }>(`admin/content/albums/${id}`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    reorderAlbum: (id: string, itemIds: string[], ctx: CallContext) => post<{ success: boolean }>(`admin/content/albums/${id}/order`, { itemIds }, ctx),
    tagBibs: (id: string, rows: Array<{ file: string; bibs: string }>, ctx: CallContext) =>
      post<{ tagged: number; notFound: string[]; notFoundCount: number }>(`admin/content/albums/${id}/bib-tags`, { rows }, ctx),

    updateItem: (id: string, payload: { title?: string | null; caption?: string | null; bibNumbers?: string; status?: "PUBLISHED" | "HIDDEN"; section?: ApiGallerySection }, ctx: CallContext) =>
      send<ApiAdminMediaItem>("PATCH", `admin/content/items/${id}`, payload, ctx),
    deleteItem: (id: string, ctx: CallContext) => request<{ success: boolean }>(`admin/content/items/${id}`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    videos: (ctx: CallContext, section?: ApiGallerySection) => get<ApiAdminMediaItem[]>(`admin/content/videos${section ? `?section=${section}` : ""}`, ctx),
    addVideoLink: (payload: { url: string; title: string; caption?: string | null; section: ApiGallerySection; status?: "PUBLISHED" | "HIDDEN" }, ctx: CallContext) =>
      post<ApiAdminMediaItem>("admin/content/videos", payload, ctx),
    community: (ctx: CallContext) => get<ApiAdminMediaItem[]>("admin/content/community", ctx),
    addCommunityLink: (
      payload: { url: string; kind: "IMAGE" | "VIDEO"; title: string; caption?: string | null; creatorHandle?: string | null; status?: "PUBLISHED" | "HIDDEN" },
      ctx: CallContext
    ) => post<ApiAdminMediaItem>("admin/content/community", payload, ctx),
    pressKit: (ctx: CallContext) => get<ApiAdminMediaItem[]>("admin/content/press-kit", ctx),

    pressList: (ctx: CallContext) => get<ApiAdminPressSummary[]>("admin/content/press", ctx),
    press: (id: string, ctx: CallContext) => get<ApiAdminPressRelease>(`admin/content/press/${id}`, ctx),
    createPress: (payload: ApiPressInput, ctx: CallContext) => post<ApiAdminPressRelease>("admin/content/press", payload, ctx),
    updatePress: (id: string, payload: Partial<ApiPressInput>, ctx: CallContext) => send<ApiAdminPressRelease>("PATCH", `admin/content/press/${id}`, payload, ctx),
    pressStatus: (id: string, payload: { status: ApiContentStatus; publishedAt?: string }, ctx: CallContext) =>
      post<ApiAdminPressRelease>(`admin/content/press/${id}/status`, payload, ctx),
    deletePress: (id: string, ctx: CallContext) => request<{ success: boolean }>(`admin/content/press/${id}`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),
    removePressFile: (id: string, which: "cover" | "attachment", ctx: CallContext) =>
      request<ApiAdminPressRelease>(`admin/content/press/${id}/${which}`, { method: "DELETE", headers: contextHeaders(ctx), cache: "no-store" }),

    /** Multipart upload (photo, video, press-kit file, press cover or attachment); large files get two minutes. */
    upload: (endpoint: string, form: FormData, ctx: CallContext) =>
      request<Record<string, unknown>>(endpoint, { method: "POST", headers: contextHeaders(ctx), body: form, cache: "no-store", signal: AbortSignal.timeout(180_000) }),
  },

  events: {
    /** Open race categories (public, from the race_categories table), always fresh. */
    list: () => get<ApiEventCategoryConfig[]>("events", {}),
    /**
     * Same list for public server-rendered pages: cached up to 60 s under `tag`, and refreshed at once
     * when an admin saves or deletes a category (revalidateTag in app/actions/adminOps.ts).
     */
    listCached: (tag: string) => request<ApiEventCategoryConfig[]>("events", { next: { revalidate: 60, tags: [tag] } }),
    /** Course maps of the open races (home page Route Map), cached like listCached and refreshed when staff save a route. */
    routesCached: (tag: string) => request<ApiRaceRoute[]>("events/routes", { next: { revalidate: 60, tags: [tag] } }),
  },
};

export interface ApiEventCategoryConfig {
  id: string;
  distance: string;
  title: string;
  fee: number;
  minAge: number;
  startTime: string;
  cutoffMinutes: number;
  capacity: number;
  isTimed: boolean;
  isActive: boolean;
  description?: string | null;
  terrain?: string | null;
  imageUrl?: string | null;
  perks?: string[] | null;
  /** Registration window (ISO date-times); null = no limit on that side. Older APIs omit them. */
  registrationOpensAt?: string | null;
  registrationClosesAt?: string | null;
  /** Admin list only: registrations using this category (a category in use cannot be deleted). */
  registrationsCount?: number;
  /** Public list only: places still available. */
  spotsLeft?: number;
  /** Admin list: the race location as staff set it (null = not set). */
  locationName?: string | null;
  locationDirections?: string | null;
  mapsLink?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  checkInRadiusM?: number;
  /** Public list: where the race starts, with a Google Maps directions link (null until set). */
  location?: ApiRaceLocation | null;
  /** Admin list: whether the race has a course map (otherwise the website shows imageUrl, the fallback). */
  hasRoute?: boolean;
  routePointCount?: number;
  routeDistanceM?: number | null;
  routeKind?: string | null;
  routeUpdatedAt?: string | null;
}

/** The race category a runner is registered in (as sent with the runner's registration). */
export interface ApiRunnerRaceCategory {
  id: string;
  distance: string;
  title: string;
  isTimed: boolean;
  startTime: string;
  cutoffMinutes: number;
  minAge: number;
}

export interface ApiPaymentTransaction {
  id: string;
  registrationNumber: string | null;
  payerName: string;
  payerEmail: string;
  distance: string | null;
  amount: number;
  gstAmount: number;
  method: string;
  referenceCode: string | null;
  status: string;
  notes: string | null;
  createdAt: string;
}

/** Query of GET admin/payments/analytics: a preset, or a custom from/to pair (YYYY-MM-DD, India time). */
export type AnalyticsRangePreset = "7d" | "30d" | "90d" | "12m" | "all";
export interface AnalyticsRangeQuery {
  range?: AnalyticsRangePreset;
  from?: string;
  to?: string;
}

export interface ApiAnalyticsPoint {
  /** First day of the bucket (YYYY-MM-DD, India time). */
  start: string;
  label: string;
  revenue: number;
  count: number;
  refunded: number;
}

export interface ApiAnalyticsSlice {
  label: string;
  amount: number;
  count: number;
  /** Share of captured revenue, in percent. */
  share: number;
}

/** Response of GET admin/payments/analytics (backend: AdminService.getPaymentAnalytics). */
export interface ApiPaymentAnalytics {
  range: {
    key: AnalyticsRangePreset | "custom";
    from: string;
    to: string;
    days: number;
    timeZone: string;
    previous: { from: string; to: string } | null;
  };
  totals: {
    collected: number;
    captured: number;
    capturedCount: number;
    gst: number;
    capturedExGst: number;
    organiserRevenue: number;
    organiserRevenueExGst: number;
    partnerPassThrough: number;
    refunded: number;
    refundedCount: number;
    refundRatePct: number;
    pending: number;
    pendingCount: number;
    transactions: number;
  };
  previous: { captured: number; capturedCount: number; refunded: number } | null;
  change: { captured: number | null; capturedCount: number | null; refunded: number | null };
  stats: {
    count: number;
    mean: number;
    median: number;
    modes: number[];
    modeCount: number;
    min: number;
    max: number;
    p25: number;
    p75: number;
    p90: number;
    stdDev: number;
  };
  series: { daily: ApiAnalyticsPoint[] | null; weekly: ApiAnalyticsPoint[]; monthly: ApiAnalyticsPoint[] };
  bySource: Array<ApiAnalyticsSlice & { key: "RACE_ENTRIES" | "EXPO_STALLS" | "TOURISM" | "SPONSORSHIPS" }>;
  byMethod: ApiAnalyticsSlice[];
  byCategory: ApiAnalyticsSlice[];
  byStatus: Array<{ status: string; amount: number; count: number }>;
  registrations: {
    count: number;
    net: number;
    gross: number;
    baseFees: number;
    addOns: number;
    discounts: number;
    averageNet: number;
    byCategory: Array<{ label: string; title: string | null; count: number; net: number; share: number }>;
  };
  generatedAt: string;
}

export interface ApiCmsBlock {
  id: string;
  slug: string;
  title: string;
  section: string;
  content: string;
  isPublished: boolean;
  updatedByEmail: string | null;
  updatedAt: string;
}

export interface ApiNotification {
  id: string;
  userId: string;
  category: string;
  title: string;
  message: string;
  href: string | null;
  isAdminFeed: boolean;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface ApiNotificationFeed {
  items: ApiNotification[];
  unreadCount: number;
}

export interface ApiNotificationCampaign {
  id: string;
  title: string;
  channel: string;
  audience: string;
  message: string;
  recipientCount: number;
  status: string;
  createdByEmail: string | null;
  sentAt: string | null;
  createdAt: string;
}

/** A ticket as the person who raised it sees it (GET support/tickets/me). */
export interface ApiMyTicket {
  id: string;
  ticketNumber: string;
  category: string;
  subject: string;
  message: string;
  priority: string;
  status: string;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What the sender gets back right after raising a ticket (POST support/tickets). */
export interface ApiCreatedTicket {
  ticketNumber: string;
  status: string;
  priority: string;
  subject: string;
  createdAt: string;
  expectedResolution: string;
}

export interface ApiSupportTicket {
  id: string;
  ticketNumber: string;
  requesterName: string;
  /** The requester's account photo (admin list); null or missing means show initials. */
  requesterAvatarUrl?: string | null;
  requesterEmail: string;
  category: string;
  subject: string;
  message: string;
  priority: string;
  status: string;
  assignedTo: string | null;
  resolutionNote: string | null;
  /** Set for tickets raised from a dashboard (the sender's role and registration number at the time). */
  requesterRole?: string | null;
  registrationNumber?: string | null;
  createdAt: string;
}

export interface ApiAdminPermissionProfile {
  id: string;
  userId: string;
  designation: string;
  department: string | null;
  isActive: boolean;
  canManageRunners: boolean;
  canAllotBibs: boolean;
  canManageVolunteers: boolean;
  canManageInfluencers: boolean;
  canManageGroups: boolean;
  canManagePartners: boolean;
  canManageIncidents: boolean;
  user: { id: string; firstName: string; lastName: string; email: string; phone: string | null; role: string | null; status: string };
}

export interface ApiAuditLog {
  id: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string | null;
  summary: string;
  createdAt: string;
}

export interface ApiPlatformSetting {
  key: string;
  value: string;
  category: string;
  description: string | null;
  updatedAt: string;
}

export interface ApiAdminOverview {
  totalRunners: number;
  /** Runners who registered with "choose my race later" and have not picked a race yet (older APIs omit it). */
  runnersAwaitingRace?: number;
  kitsCollectedCount: number;
  totalVolunteers: number;
  totalInfluencers: number;
  totalGroups: number;
  openIncidentsCount: number;
  pendingApprovalsCount: number;
  pendingQuotaAppealsCount: number;
  totalRevenue: number;
  categoryBreakdown: { distance: string; count: number }[];
  tshirtBreakdown: { size: string; count: number }[];
}

export type ApiCommunityStatus = "OWNER" | "MEMBER" | "PENDING" | "REJECTED" | "NONE";

export type ApiCommunityVisibility = "PUBLIC" | "PRIVATE";

/** My role inside a community. */
export type ApiCommunityRole = "OWNER" | "ADMIN" | "MEMBER";

/** The place where a community runs, as the owner or an admin enters it. Only the name is required. */
export interface ApiCommunityGroundInput {
  name: string;
  area?: string | null;
  /** A Google Maps link (https). */
  mapUrl?: string | null;
  /** Usual run days and time. */
  schedule?: string | null;
  meetingNote?: string | null;
  /** Where members mark attendance. Both or neither; null clears it. */
  latitude?: number | null;
  longitude?: number | null;
  radiusM?: number;
}

/** A community's saved ground. */
export interface ApiCommunityGround {
  id: string;
  name: string;
  area: string | null;
  mapUrl: string | null;
  schedule: string | null;
  meetingNote: string | null;
  latitude: number | null;
  longitude: number | null;
  radiusM: number;
}

/** What an owner (or admin, for the info fields) can set. */
export interface ApiCommunityInput {
  name: string;
  description: string;
  city: string;
  focus?: string;
  visibility?: ApiCommunityVisibility;
  /** "Send messages: only admins". */
  adminsOnlyPost?: boolean;
  /** Create only: runners from my own roster to add (at least one for a private community). */
  memberIds?: string[];
  /** Where the group runs: one ground (required when creating; on edit it replaces the ground). */
  ground?: ApiCommunityGroundInput;
}

export interface ApiQuotaAppealView {
  status: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
  requested: number | null;
  reason: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  /** The organisers' note on the last decision. */
  note: string | null;
}

/** How many communities an organiser may own (5 unless an admin raised it) and their request for more. */
export interface ApiCommunityQuota {
  max: number;
  used: number;
  remaining: number;
  appeal: ApiQuotaAppealView;
}

export interface ApiAdminQuotaAppeal {
  userId: string;
  organisation: string;
  owner: { id: string; name: string; email: string; role: string | null };
  max: number;
  used: number;
  appeal: ApiQuotaAppealView;
}

export interface ApiAdminQuotaAppealList {
  appeals: ApiAdminQuotaAppeal[];
  pending: number;
}

/** Open items per appeal queue. */
export interface ApiAppealsSummary {
  profiles: number;
  runnerLimit: number;
  communityLimit: number;
  memberLimit: number;
  lateEntry: number;
  volunteer: number;
  sponsorOffers: number;
  tourismPackages?: number;
  total: number;
}

export interface ApiAdminSidebarCounts {
  appeals: number;
  runners: number;
  volunteers: number;
  influencers: number;
  teams: number;
  schools: number;
  corporates: number;
  sponsors: number;
  sponsorDeals?: number;
  vendors: number;
  tourism: number;
  bookings: number;
  support: number;
  chatReports: number;
  moderationReports?: number;
  communities: number;
}

export interface ApiCommunityLimitAppeal {
  status: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
  requested: number | null;
  reason: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
}

export interface ApiCommunity {
  id: string;
  name: string;
  description: string;
  city: string;
  focus: string | null;
  clubName: string;
  /** Where the group runs. Null for older communities that have not added one yet. */
  ground: ApiCommunityGround | null;
  visibility: ApiCommunityVisibility;
  memberCount: number;
  /** Seats, the owner included (100 unless an admin raised it). */
  maxMembers: number;
  isFull: boolean;
  /** Frozen by the organisers: no joins, read-only chat. */
  frozen: boolean;
  myStatus: ApiCommunityStatus;
  /** My role inside it (admins show as MEMBER in myStatus); null when I am not in it. */
  myRole: ApiCommunityRole | null;
  /** Only the owner and admins can send messages in the group chat. */
  adminsOnlyPost: boolean;
  createdAt: string;
  /** Only for the owner and members. */
  channelId: string | null;
  /** Owner only. */
  frozenReason: string | null;
  /** Owner only. */
  limitAppeal: ApiCommunityLimitAppeal | null;
}

export interface ApiCommunityPage {
  communities: ApiCommunity[];
  page: number;
  hasMore: boolean;
}

export interface ApiAdminCommunity {
  id: string;
  name: string;
  clubName: string;
  city: string;
  /** Name of the ground where it runs, if one was added. */
  groundName: string | null;
  visibility: ApiCommunityVisibility;
  memberCount: number;
  maxMembers: number;
  owner: { id: string; name: string; email: string; role: string | null };
  frozenAt: string | null;
  frozenReason: string | null;
  deletedAt: string | null;
  limitAppeal: ApiCommunityLimitAppeal;
  createdAt: string;
}

export type ApiAdminCommunityFilter = "all" | "appeals" | "appeal-history" | "frozen" | "deleted";

export interface ApiAdminCommunityList {
  communities: ApiAdminCommunity[];
  total: number;
  page: number;
  totalPages: number;
  pendingAppeals: number;
}

export interface ApiMyCommunity extends ApiCommunity {
  pendingRequests: number;
}

export interface ApiCommunityDetail extends ApiCommunity {
  ownerName: string;
  adminCount: number;
  /** Owner and admins only (0 for everyone else). */
  pendingRequests: number;
}

export interface ApiJoinRequest {
  id: string;
  note: string | null;
  createdAt: string;
  person: { id: string; name: string; role: string | null; avatarUrl?: string | null };
}

export interface ApiCommunityMember {
  id: string;
  name: string;
  role: string | null;
  /** Their role in this community. */
  memberRole: ApiCommunityRole;
  isOwner: boolean;
  joinedAt: string;
  avatarUrl?: string | null;
}

export interface ApiEligibleCommunityRunner {
  id: string;
  name: string;
  /** Profile photo address; null or missing means show initials. */
  avatarUrl?: string | null;
  email: string;
  registrationNumber: string | null;
  distance: string | null;
}

export type ApiChatReportStatus = "PENDING" | "UNDER_REVIEW" | "RESOLVED" | "DISMISSED";
export type ApiChatReportAction = "NONE" | "WARNING" | "USER_SUSPENDED";

export interface ApiChatReport {
  id: string;
  reporter: { id: string; name: string; role: string | null };
  reportedUser: { id: string; name: string; role: string | null };
  reason: string;
  description: string | null;
  /** The latest messages of the chat, saved when the report was made. */
  evidence: Array<{ id: string; senderId: string | null; senderName: string; body: string; deleted: boolean; createdAt: string }>;
  status: ApiChatReportStatus;
  actionTaken: ApiChatReportAction;
  adminNotes: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface ApiChatReportList {
  total: number;
  page: number;
  totalPages: number;
  reports: ApiChatReport[];
}

export interface ApiAdminUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  /** Profile photo address; null or missing means show initials. */
  avatarUrl?: string | null;
  role: ApiRole | null;
  status: "PENDING_ONBOARDING" | "PENDING_APPROVAL" | "ACTIVE" | "SUSPENDED";
  registrationSource: "SELF_REGISTERED" | "SCHOOL_REGISTERED" | "CORPORATE_REGISTERED" | "TEAM_REGISTERED";
  createdAt: string;
}

export interface ApiManagedRunnerInput {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  categoryDistance?: string;
  dateOfBirth: string;
  gender: string;
  bloodGroup: string;
  tshirtSize: string;
  bibName: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  medicalNotes?: string;
  city: string;
  state: string;
  pincode: string;
  estimatedFinishTime?: string;
}

export interface ApiManagedRunner {
  userId: string;
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  /** Profile photo address; null or missing means show initials. */
  avatarUrl?: string | null;
  email: string;
  phone: string | null;
  initialTempPassword: string | null;
  passwordChangedAt: string | null;
  registrationSource: "SELF_REGISTERED" | "SCHOOL_REGISTERED" | "CORPORATE_REGISTERED" | "TEAM_REGISTERED";
  registrationNumber: string;
  distance: string;
  raceTitle: string;
  dateOfBirth: string;
  ageOnRaceDay: number;
  gender: string;
  bibName: string;
  bibNumber: string | null;
  bloodGroup: string;
  tshirtSize: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  medicalNotes?: string | null;
  city?: string;
  state?: string;
  pincode?: string;
  estimatedFinishTime?: string | null;
  kitCollectedAt?: string | null;
  entryStatus?: "NOT_ENTERED" | "PAYMENT_PENDING" | "PAID";
  paymentStatus: string | null;
  netAmount?: number;
  qrCodeToken: string | null;
  createdAt: string;
}

export interface ApiGroupPaymentOrder {
  id: string;
  receipt: string;
  providerOrderId: string;
  providerPaymentId: string | null;
  runnerCount: number;
  amountInr: number;
  currency: string;
  status: string;
  method: string | null;
  failureReason: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface ApiGroupDashboard {
  role: "TEAM_CAPTAIN" | "CORPORATE_MANAGER" | "SCHOOL_COORDINATOR";
  accountStatus?: string;
  identity: {
    firstName: string;
    lastName: string;
    fullName: string;
    email: string;
    phone: string | null;
  };
  profile: Record<string, unknown>;
  quota: {
    used: number;
    maxRunnerQuota: number;
    remaining: number;
    appealStatus: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
    appealRequestedQuota: number | null;
    appealReason: string | null;
  };
  runners: ApiManagedRunner[];
}

export interface ApiPartnerDashboard {
  role: "SPONSOR" | "VENDOR" | "TOURISM_PARTNER";
  accountStatus: string;
  identity: {
    firstName: string;
    lastName: string;
    fullName: string;
    email: string;
    phone: string | null;
  };
  profile: Record<string, unknown>;
}

export interface ApiAdminGroupRunnerRow {
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  entryStatus: "NOT_ENTERED" | "PAYMENT_PENDING" | "PAID";
  registrationNumber: string | null;
  distance: string | null;
  raceTitle: string | null;
  bibNumber: string | null;
  bibName: string;
  tshirtSize: string;
  gender: string;
  netAmount: number;
  paymentStatus: string | null;
  kitCollectedAt: string | null;
  createdAt: string;
}

export interface ApiAdminGroupRunnersResponse {
  organisation: {
    userId: string;
    name: string;
    role: string | null;
    accountStatus: string;
    maxRunnerQuota: number;
  };
  summary: {
    total: number;
    notEntered: number;
    paymentPending: number;
    paid: number;
  };
  runners: ApiAdminGroupRunnerRow[];
}

export interface ApiQuotaAppeal {
  type: "team" | "corporate" | "school";
  id: string;
  organizationName: string;
  contact: { firstName: string; lastName: string; fullName: string; email: string; phone: string | null; avatarUrl?: string | null };
  currentQuota: number;
  requestedQuota: number | null;
  reason: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  submittedAt: string | null;
}

export interface ApiRunnerLateAppeal {
  id: string;
  categoryId: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "USED";
  adminNote: string | null;
  expiresAt: string | null;
  createdAt: string;
  category: { id: string; distance: string; title: string };
}

export interface ApiAdminRunnerAppeal {
  id: string;
  userId: string | null;
  fullName: string;
  email: string;
  phone: string | null;
  categoryId: string;
  categoryDistance?: string;
  categoryTitle: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "USED";
  adminNote: string | null;
  expiresAt: string | null;
  createdAt: string;
  reviewedAt: string | null;
  usedAt: string | null;
}

/** A volunteer application re-appealed after a rejection (admin Appeals section). */
export interface ApiAdminVolunteerAppeal {
  id: string;
  userId: string;
  fullName: string;
  /** Profile photo address; null or missing means show initials. */
  avatarUrl?: string | null;
  email: string;
  phone: string | null;
  rolePreference: string;
  /** pending = waiting for a decision; approved / rejected = the latest decision. */
  status: string;
  reappealCount: number;
  reappealReason: string | null;
  reappealedAt: string | null;
  rejectedAt: string | null;
  rejectionNote: string | null;
  firstSubmittedAt: string;
}

export interface ApiAdminApplications {
  corporates: Array<Record<string, unknown> & { id: string; status: string; contact: { fullName: string; email: string; phone: string | null; avatarUrl?: string | null } }>;
  schools: Array<Record<string, unknown> & { id: string; status: string; contact: { fullName: string; email: string; phone: string | null; avatarUrl?: string | null } }>;
  sponsors: Array<Record<string, unknown> & { id: string; status: string; contact: { fullName: string; email: string; phone: string | null; avatarUrl?: string | null } }>;
  vendors: Array<Record<string, unknown> & { id: string; status: string; contact: { fullName: string; email: string; phone: string | null; avatarUrl?: string | null } }>;
  tourism: Array<Record<string, unknown> & { id: string; status: string; contact: { fullName: string; email: string; phone: string | null; avatarUrl?: string | null } }>;
  teams?: Array<Record<string, unknown> & { id: string; status: string; contact: { fullName: string; email: string; phone: string | null; avatarUrl?: string | null } }>;
}

export type SponsorSubmissionStatus = "PENDING" | "IN_DISCUSSION" | "APPROVED" | "REJECTED";

export interface ApiSponsorOffer {
  id: string;
  sponsorId: string;
  title: string;
  offerCategory: string;
  description: string;
  estimatedValue: string | null;
  status: SponsorSubmissionStatus;
  adminNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiSponsorGiveaway {
  id: string;
  sponsorId: string;
  title: string;
  distributionChannel: string;
  quantity: string;
  targetAudience: string | null;
  description: string;
  couponCode: string | null;
  isActive: boolean;
  status: SponsorSubmissionStatus;
  adminNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiAdminSponsorOffer extends ApiSponsorOffer {
  brandName: string;
  tierInterest: string;
  contact: { fullName: string; email: string; phone: string | null; avatarUrl?: string | null };
}

export interface ApiAdminSponsorGiveaway extends ApiSponsorGiveaway {
  brandName: string;
  tierInterest: string;
  contact: { fullName: string; email: string; phone: string | null; avatarUrl?: string | null };
}

export interface ApiAdminSponsorSubmissions {
  offers: ApiAdminSponsorOffer[];
  giveaways: ApiAdminSponsorGiveaway[];
}

// ---------- Sponsor deals (messages, versioned terms, payment requests, checklist) ----------

export type ApiSponsorMessageTopic = "GENERAL" | "APPLICATION" | "TERMS" | "PAYMENT" | "OFFER" | "GIVEAWAY" | "DELIVERABLE";
export type ApiSponsorTermsStatus = "SENT" | "ACCEPTED" | "CHANGES_REQUESTED" | "WITHDRAWN" | "SUPERSEDED";
export type ApiSponsorPaymentStatus = "REQUESTED" | "PAID" | "CANCELLED";
export type ApiSponsorDeliverableStatus = "TODO" | "IN_PROGRESS" | "DONE";
export type ApiSponsorDeliverableOwner = "ORGANISER" | "SPONSOR";
/** Where the deal stands, from the application status and the newest terms. */
export type ApiSponsorDealStage =
  | "APPLICATION_PENDING"
  | "NEGOTIATING"
  | "TERMS_SENT"
  | "CHANGES_REQUESTED"
  | "REVISION_SENT"
  | "AGREED"
  | "REJECTED";

export interface ApiSponsorTerms {
  id: string;
  sponsorId: string;
  version: number;
  tier: string;
  amountInr: number;
  inclusions: string;
  paymentTerms: string | null;
  status: ApiSponsorTermsStatus;
  sentAt: string;
  responseNote: string | null;
  respondedAt: string | null;
  updatedAt: string;
}

export interface ApiSponsorMessage {
  id: string;
  sponsorId: string;
  authorId: string | null;
  authorName: string;
  authorType: "SPONSOR" | "STAFF" | "SYSTEM";
  internal: boolean;
  body: string;
  topic: ApiSponsorMessageTopic;
  refId: string | null;
  createdAt: string;
}

export interface ApiSponsorPayment {
  id: string;
  reference: string;
  title: string;
  note: string | null;
  amountInr: number;
  dueDate: string | null;
  overdue: boolean;
  status: ApiSponsorPaymentStatus;
  paidAt: string | null;
  providerPaymentId: string | null;
  method: string | null;
  cancelledReason: string | null;
  cancelledAt: string | null;
  /** Payments that arrived but could not be used (request changed, cancelled or already paid): to be refunded. */
  refundDue: Array<{ orderId: string; paymentId: string | null; amountInr: number; reason: string | null }>;
  createdAt: string;
  updatedAt: string;
}

export interface ApiAdminSponsorPayment extends ApiSponsorPayment {
  sponsor: { id: string; brandName: string; contact: { fullName: string; email: string; phone: string | null } };
}

export interface ApiSponsorDeliverable {
  id: string;
  sponsorId: string;
  title: string;
  details: string | null;
  owner: ApiSponsorDeliverableOwner;
  dueDate: string | null;
  status: ApiSponsorDeliverableStatus;
  proofUrl: string | null;
  termsVersion: number | null;
  sortOrder: number;
  updatedAt: string;
}

export interface ApiSponsorDeliverableInput {
  title: string;
  details?: string;
  owner?: ApiSponsorDeliverableOwner;
  dueDate?: string;
  status?: ApiSponsorDeliverableStatus;
  proofUrl?: string;
}

export interface ApiSponsorDealSummary {
  agreedInr: number | null;
  paidInr: number;
  requestedInr: number;
  overdueCount: number;
  openRequests: number;
}

interface ApiSponsorDealBody {
  stage: ApiSponsorDealStage;
  unread: number;
  terms: ApiSponsorTerms[];
  messages: ApiSponsorMessage[];
  payments: ApiSponsorPayment[];
  deliverables: ApiSponsorDeliverable[];
  summary: ApiSponsorDealSummary;
  acceptedVersion: number | null;
}

export interface ApiSponsorDeal extends ApiSponsorDealBody {
  sponsor: { id: string; brandName: string; tierInterest: string; budgetBand: string; status: string; decisionNote: string | null };
}

export interface ApiAdminSponsorDeal extends ApiSponsorDealBody {
  sponsor: {
    id: string;
    userId: string;
    brandName: string;
    industry: string;
    tierInterest: string;
    budgetBand: string;
    brandWebsite: string | null;
    proposalDeliverables: string | null;
    status: string;
    decisionNote: string | null;
    submittedAt: string;
    accountStatus: string;
    contact: { fullName: string; email: string; phone: string | null; avatarUrl?: string | null };
  };
  offers: ApiSponsorOffer[];
  giveaways: ApiSponsorGiveaway[];
}

export interface ApiAdminSponsorDealRow extends ApiSponsorDealSummary {
  id: string;
  brandName: string;
  industry: string;
  tierInterest: string;
  status: string;
  contact: { fullName: string; email: string; phone: string | null; avatarUrl?: string | null };
  stage: ApiSponsorDealStage;
  latestTerms: { status: ApiSponsorTermsStatus; amountInr: number; version: number; tier: string } | null;
  agreedTier: string | null;
  deliverables: number;
  unread: number;
  messageCount?: number;
  lastMessageAt: string | null;
  lastMessageBody?: string | null;
  lastMessageAuthorType?: string | null;
}

export interface ApiSponsorPaymentsPage {
  sponsor: { brandName: string; status: string };
  payments: ApiSponsorPayment[];
  summary: ApiSponsorDealSummary;
}

export interface ApiSponsorOrder {
  orderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  paymentId: string;
  reference: string;
  title: string;
  prefill: { name: string; email: string; contact: string };
}

export interface ApiSponsorVerifyResult {
  status: "PAID" | "REFUND_DUE";
  reference: string;
  message: string | null;
}

// ------------------------------------------------------------------------------------------------
// Results & media publishing (admin console -> /results and /media)
// ------------------------------------------------------------------------------------------------

/** Tag for every cached public content call; admin content actions refresh it at once. */
export const CONTENT_CACHE_TAG = "public-content";

export type ApiContentStatus = "DRAFT" | "PUBLISHED" | "HIDDEN";
/** EVENT albums and videos show on /media; RACE_DAY ones on /results. */
export type ApiGallerySection = "EVENT" | "RACE_DAY";
export type ApiResultStatus = "FINISHED" | "DNF" | "DNS" | "DSQ";

export interface ApiPaged<T> {
  total: number;
  page: number;
  pageSize: number;
  items: T[];
}

export interface ApiPublicMediaItem {
  id: string;
  kind: "IMAGE" | "VIDEO" | "DOCUMENT";
  source: "UPLOAD" | "EMBED" | "LINK";
  url: string;
  title: string | null;
  caption: string | null;
  creatorHandle?: string | null;
  /** Player address for YouTube / Vimeo / Cloudflare Stream / Instagram embeds. */
  embedUrl: string | null;
  thumbnailUrl: string | null;
  mime: string | null;
  bytes: number | null;
  fileName: string | null;
  publishedAt: string | null;
}

export interface ApiPublicAlbum {
  slug: string;
  title: string;
  description: string | null;
  eventDate: string | null;
  publishedAt: string | null;
  raceCategory: { distance: string; title: string } | null;
  photoCount: number;
  coverUrl: string | null;
}

export interface ApiPublicAlbumDetail {
  slug: string;
  title: string;
  description: string | null;
  section: ApiGallerySection;
  eventDate: string | null;
  publishedAt: string | null;
  raceCategory: { distance: string; title: string } | null;
  items: ApiPublicMediaItem[];
}

export interface ApiPublicPressSummary {
  slug: string;
  title: string;
  summary: string;
  coverUrl: string | null;
  publishedAt: string | null;
  attachmentUrl: string | null;
}

export interface ApiPublicPressRelease extends ApiPublicPressSummary {
  body: string;
  attachmentName: string | null;
  updatedAt: string;
  more: Array<{ slug: string; title: string; publishedAt: string | null }>;
}

export interface ApiPublishedRace {
  distance: string;
  title: string;
  publishedAt: string | null;
  finishers: number;
  starters: number;
}

export interface ApiMediaHighlights {
  press: ApiPublicPressSummary[];
  community?: ApiPublicMediaItem[];
  albums: ApiPublicAlbum[];
  photos?: ApiPublicMediaItem[];
  videos: ApiPublicMediaItem[];
  pressKitFiles: number;
  pressKit?: ApiPublicMediaItem[];
}

export interface ApiResultsHighlights {
  races: ApiPublishedRace[];
  leaderboards?: Array<{ distance: string; title: string; total: number; items: ApiPublicResult[] }>;
  albums: ApiPublicAlbum[];
  photos?: ApiPublicMediaItem[];
  videos: ApiPublicMediaItem[];
}

export interface ApiPublicResult {
  id: string;
  name: string;
  bib: string | null;
  gender: "M" | "F" | "X" | null;
  distance: string;
  raceTitle: string;
  status: ApiResultStatus;
  gunTime: string | null;
  netTime: string | null;
  overallRank: number | null;
  genderRank: number | null;
  categoryRank: number | null;
  ageCategory: string | null;
}

export interface ApiPublicResultDetail extends ApiPublicResult {
  finishers: number;
  splits: Array<{ label: string; distanceKm: number | null; elapsed: string | null }>;
}

export interface ApiLeaderboard {
  race: { distance: string; title: string; publishedAt: string | null; note: string | null };
  total: number;
  page: number;
  pageSize: number;
  ageCategories: string[];
  results: ApiPublicResult[];
}

export interface ApiResultRace {
  id: string;
  distance: string;
  title: string;
  isTimed: boolean;
  isActive: boolean;
  paidRunners: number;
  results: { total: number; finished: number; dnf: number; dns: number; dsq: number };
  release: { status: ApiContentStatus; publishedAt: string | null; publishedByEmail: string | null; note: string | null };
}

export interface ApiAdminResult {
  id: string;
  status: ApiResultStatus;
  gunTimeSeconds: number | null;
  netTimeSeconds: number | null;
  overallRank: number | null;
  genderRank: number | null;
  categoryRank: number | null;
  ageCategory: string | null;
  registrationNumber: string;
  bibNumber: string | null;
  gender: string;
  age: number;
  name: string;
}

export interface ApiAdminResultList {
  total: number;
  page: number;
  pageSize: number;
  results: ApiAdminResult[];
}

/** One row of the timing company's sheet, as text (the API checks every value). */
export interface ApiResultImportRow {
  bib?: string | null;
  registrationNumber?: string | null;
  status: string;
  gunTime?: string;
  netTime?: string;
  overallRank?: string;
  genderRank?: string;
  categoryRank?: string;
  ageCategory?: string | null;
}

export interface ApiResultImportOutcome {
  saved: boolean;
  summary: { rows: number; valid: number; create: number; update: number; problems: number };
  problems: Array<{ row: number; message: string }>;
}

export interface ApiResultEntryInput {
  status: ApiResultStatus;
  gunTimeSeconds?: number | null;
  netTimeSeconds?: number | null;
  overallRank?: number | null;
  genderRank?: number | null;
  categoryRank?: number | null;
  ageCategory?: string | null;
}

export interface ApiAlbumInput {
  title: string;
  description?: string | null;
  section: ApiGallerySection;
  raceCategoryId?: string | null;
  eventDate?: string | null;
}

export interface ApiAdminAlbum {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  section: ApiGallerySection;
  raceCategoryId: string | null;
  raceCategory: { id: string; distance: string; title: string } | null;
  eventDate: string | null;
  coverItemId: string | null;
  status: ApiContentStatus;
  publishedAt: string | null;
  updatedAt: string;
  itemCount: number;
  coverUrl: string | null;
}

export interface ApiAdminMediaItem {
  id: string;
  albumId: string | null;
  section: "EVENT" | "RACE_DAY" | "PRESS_KIT" | "COMMUNITY";
  kind: "IMAGE" | "VIDEO" | "DOCUMENT";
  source: "UPLOAD" | "EMBED" | "LINK";
  url: string;
  originalName: string | null;
  mime: string | null;
  bytes: number | null;
  title: string | null;
  caption: string | null;
  creatorHandle?: string | null;
  embedProvider: string | null;
  embedId: string | null;
  bibNumbers: string[];
  sortOrder: number;
  status: ApiContentStatus;
  publishedAt: string | null;
  createdAt: string;
  embedUrl: string | null;
  thumbnailUrl: string | null;
}

export interface ApiAdminAlbumDetail extends Omit<ApiAdminAlbum, "itemCount" | "coverUrl"> {
  items: ApiAdminMediaItem[];
}

export interface ApiPressInput {
  title: string;
  summary: string;
  body: string;
  slug?: string;
}

export interface ApiAdminPressSummary {
  id: string;
  slug: string;
  title: string;
  summary: string;
  status: ApiContentStatus;
  publishedAt: string | null;
  coverUrl: string | null;
  attachmentName: string | null;
  updatedAt: string;
  updatedByEmail: string | null;
}

export interface ApiAdminPressRelease extends ApiAdminPressSummary {
  body: string;
  attachmentUrl: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------- tourism marketplace

export type ApiTourismKind = "STAY" | "PACKAGE" | "TRANSPORT" | "TOUR" | "OTHER";
export type ApiTourismPackageStatus = "DRAFT" | "PENDING" | "APPROVED" | "REJECTED" | "HIDDEN";
export type ApiTourismBookingStatus =
  | "REQUESTED"
  | "AWAITING_PAYMENT"
  | "CONFIRMED"
  | "CHECKED_IN"
  | "NO_SHOW"
  | "DECLINED"
  | "CANCELLED"
  | "EXPIRED";

export interface ApiTourismRating {
  average: number | null;
  count: number;
}

export interface ApiTourismPartnerPublic {
  id: string;
  businessName: string;
  serviceType: string;
  location: string;
  distanceFromStartLine: string | null;
  amenities: string[];
  latitude: number | null;
  longitude: number | null;
  /** Approximate straight-line km to the start line (from the partner's map pin). */
  distanceKm: number | null;
  verified: boolean;
  rating: ApiTourismRating;
}

export interface ApiTourismStartLine {
  name: string;
  latitude: number;
  longitude: number;
  approximate: boolean;
}

export interface ApiTourismMeta {
  startLine: ApiTourismStartLine;
  amenities: string[];
  documentTypes: string[];
}

/** One message in the conversation under a review. The badge (Host / Admin) is decided by the server. */
export interface ApiTourismReviewReply {
  id: string;
  reviewId: string;
  userId: string | null;
  authorName: string;
  authorRole: "USER" | "OWNER" | "ADMIN" | string;
  body: string;
  createdAt: string;
  /** Set when the author changed the text. */
  editedAt: string | null;
}

export type ApiTourismReportAction = "NONE" | "HIDE_REVIEW" | "DELETE_REVIEW" | "DELETE_REPLY";
export type ApiTourismReportResult = { success: boolean; alreadyReported: boolean };

export type ApiTourismPackageReportCategory =
  | "MISLEADING_DETAILS"
  | "WRONG_PRICE_OR_LOCATION"
  | "SCAM_OR_FRAUD"
  | "INAPPROPRIATE_CONTENT"
  | "OTHER";

export type ApiTourismPackageReportAction = "NONE" | "HIDE_PACKAGE" | "DELETE_PACKAGE";

/** A report filed by any signed-in user against a tourism package (full CRUD for reporter while OPEN, and admin). */
export interface ApiTourismPackageReport {
  id: string;
  packageId: string | null;
  packageStatus: string | null;
  packageDeleted: boolean;
  reporterId: string;
  reporterName: string;
  reporterEmail: string | null;
  reporterRole: string | null;
  category: ApiTourismPackageReportCategory;
  reason: string;
  snapshotTitle: string;
  snapshotPartnerName: string;
  snapshotPriceInr: number;
  snapshotMapsUrl: string | null;
  status: "OPEN" | "RESOLVED" | "DISMISSED";
  action: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A report on a review or reply, with a copy of what was reported (kept even if the content is removed). */
export interface ApiTourismReviewReport {
  id: string;
  kind: "REVIEW" | "REPLY";
  reviewId: string | null;
  replyId: string | null;
  reason: string;
  status: "OPEN" | "RESOLVED" | "DISMISSED" | string;
  createdAt: string;
  reporterName: string;
  snapshot: string;
  snapshotAuthor: string | null;
  currentText: string | null;
  contentRemoved: boolean;
  reviewHidden: boolean;
  packageId: string | null;
  partnerId: string | null;
  packageTitle: string | null;
  partnerName: string | null;
  action: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
}

export interface ApiTourismReview {
  id: string;
  userId?: string | null;
  packageId?: string | null;
  authorName: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  /** The conversation under the review, oldest first. */
  replies: ApiTourismReviewReply[];
}

export interface ApiTourismOwnReview extends ApiTourismReview {
  hidden: boolean;
  hiddenReason: string | null;
  updatedAt: string;
}

export interface ApiTourismManagedReview extends ApiTourismOwnReview {
  /** Open reports on this review (staff list only). */
  openReports?: number;
  packageId: string | null;
  partnerId: string | null;
  bookingReference: string | null;
  packageTitle: string | null;
  partnerName: string | null;
  stayDate: string | null;
}

export interface ApiTourismDocument {
  id: string;
  docType: string;
  contentType: string;
  uploadedAt: string;
}

export interface ApiTourismVerification {
  state: "VERIFIED" | "REQUESTED" | "NEEDS_CHANGES" | "NOT_REQUESTED";
  verifiedAt: string | null;
  requestedAt: string | null;
  note: string | null;
  documents: ApiTourismDocument[];
}

export interface ApiTourismPartnerDetails {
  id: string;
  businessName: string;
  status: string;
  amenities: string[];
  latitude: number | null;
  longitude: number | null;
  distanceKm: number | null;
  verification: ApiTourismVerification;
}

export interface ApiTourismAdminPartner {
  id: string;
  businessName: string;
  serviceType: string;
  location: string;
  status: string;
  submittedAt: string;
  amenities: string[];
  latitude: number | null;
  longitude: number | null;
  distanceKm: number | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  accountSuspended: boolean;
  packageCount: number;
  bookingCount: number;
  verification: ApiTourismVerification;
}

/** A package as the public sees it. Dates are YYYY-MM-DD (India). */
export interface ApiTourismPackage {
  id: string;
  kind: ApiTourismKind;
  title: string;
  summary: string;
  includes: string[];
  imageUrl: string | null;
  priceInr: number;
  unitLabel: string;
  runnerDiscountPct: number;
  totalCapacity?: number | null;
  totalRemaining?: number | null;
  maxGuestsPerUnit: number;
  durationNights: number;
  minNights: number;
  maxNights: number;
  availableFrom: string;
  availableTo: string;
  mapsUrl?: string | null;
  featured: boolean;
  amenities: string[];
  rating: ApiTourismRating;
  partner: ApiTourismPartnerPublic;
}

export interface ApiTourismPackageDetail extends ApiTourismPackage {
  ownerUserId?: string;
  description: string;
  cancellationPolicy: string;
  availability: { date: string; remaining: number }[];
  reviews: ApiTourismReview[];
  startLine: ApiTourismStartLine;
}

export interface ApiTourismPartnerPage {
  partner: ApiTourismPartnerPublic;
  /** The partner's account (so the host sees "Reply as the host"). */
  ownerUserId?: string;
  startLine: ApiTourismStartLine;
  packages: ApiTourismPackage[];
  reviews: ApiTourismReview[];
}

export interface ApiTourismPackageInput {
  kind: ApiTourismKind;
  title: string;
  summary: string;
  description: string;
  includes: string[];
  amenities?: string[];
  priceInr: number;
  runnerDiscountPct: number;
  capacityPerDay: number;
  totalCapacity?: number | null;
  maxGuestsPerUnit: number;
  durationNights: number;
  minNights: number;
  maxNights: number;
  availableFrom: string;
  availableTo: string;
  cancellationPolicy: string;
  mapsUrl?: string | null;
}

export interface ApiTourismOwnerPackage extends ApiTourismPackageInput {
  id: string;
  imageUrl: string | null;
  unitLabel: string;
  status: ApiTourismPackageStatus;
  adminNote: string | null;
  featured: boolean;
  submittedAt: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Bookings per status. */
  bookingCounts: Partial<Record<ApiTourismBookingStatus, number>>;
}

export interface ApiTourismAdminPackage extends ApiTourismOwnerPackage {
  partner: {
    id: string;
    businessName: string;
    serviceType: string;
    location: string;
    status: string;
    contactName: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    accountSuspended: boolean;
  };
}

export interface ApiTourismBookingRequest {
  packageId: string;
  startDate: string;
  endDate?: string;
  units: number;
  guests?: number;
  guestName: string;
  guestPhone: string;
  specialRequests?: string;
}

export interface ApiTourismPayment {
  status: "PAID" | "REFUND_DUE" | "REFUNDED";
  amountInr: number;
  paidAt: string | null;
  paymentId: string | null;
  method?: string | null;
  receipt?: string | null;
  orderId?: string | null;
  refundedAt: string | null;
  refundReference: string | null;
  note: string | null;
}

interface ApiTourismBookingCore {
  id: string;
  reference: string;
  packageId: string | null;
  kind: ApiTourismKind;
  packageTitle: string;
  partnerName: string;
  startDate: string;
  endDate: string;
  nights: number;
  units: number;
  guests: number;
  unitPriceInr: number;
  discountPct: number;
  totalInr: number;
  status: ApiTourismBookingStatus;
  respondBy: string | null;
  acceptedAt: string | null;
  payBy: string | null;
  paidAt: string | null;
  partnerNote: string | null;
  cancelledAt: string | null;
  cancelledBy: "GUEST" | "PARTNER" | "ADMIN" | "SYSTEM" | null;
  cancelReason: string | null;
  refundStatus: "DUE" | "REFUNDED" | null;
  specialRequests: string | null;
  createdAt: string;
  payment: ApiTourismPayment | null;
}

export interface ApiTourismGuestBooking extends ApiTourismBookingCore {
  imageUrl: string | null;
  cancellationPolicy: string | null;
  mapsUrl?: string | null;
  location: string | null;
  /** Shared once the booking is paid. */
  partnerContact: { name: string; phone: string | null; email: string | null } | null;
  guestName?: string;
  guestPhone?: string;
  guestEmail?: string;
  partnerId?: string | null;
  mapPin?: { latitude: number; longitude: number } | null;
  hasVoucher?: boolean;
  canReview?: boolean;
  review?: ApiTourismOwnReview | null;
}

export interface ApiTourismBookingEdit {
  startDate?: string;
  endDate?: string;
  units?: number;
  guests?: number;
  unitPriceInr?: number;
  discountPct?: number;
  guestName?: string;
  guestPhone?: string;
  specialRequests?: string;
  reason: string;
  /** updatedAt of the booking as staff loaded it: the API refuses the edit if it changed since. */
  version?: string;
}

export interface ApiTourismPartnerBooking extends ApiTourismBookingCore {
  guestName: string;
  /** Shared once the partner has accepted the request. */
  guestPhone: string | null;
  guestEmail: string | null;
}

export interface ApiTourismAdminBooking extends ApiTourismBookingCore {
  partnerId: string | null;
  guestName: string;
  guestPhone: string;
  guestEmail: string;
  guestAccountDeleted: boolean;
  updatedAt?: string;
}

export interface ApiTourismOrder {
  orderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  bookingId: string;
  reference: string;
  payBy: string | null;
  prefill: { name: string; email: string; contact: string };
}

export interface ApiTourismVerifyResult {
  status: "CONFIRMED" | "REFUND_DUE";
  reference: string;
  message: string | null;
}

export interface ApiTrainingSlot {
  /** 0 = Sunday. */
  weekday: number;
  start: string;
  end: string;
  /** Attendance opens this many minutes before the start (default 30). */
  opensBeforeMin?: number;
  /** Attendance closes this many minutes before the end (default 0). */
  closesBeforeEndMin?: number;
}

export interface ApiTrainingSessionInput {
  date: string;
  start: string;
  end: string;
  opensBeforeMin?: number;
  closesBeforeEndMin?: number;
}

export interface ApiTrainingSession {
  id: string;
  startsAt: string;
  endsAt: string;
  opensAt: string;
  closesAt: string;
  extra: boolean;
  cancelled: boolean;
}

type ApiAttendanceStatus = "PRESENT" | "LATE" | "ABSENT" | "NOT_YET";

export interface ApiMyTraining {
  canManage: boolean;
  locationSet: boolean;
  radiusM: number | null;
  slots: ApiTrainingSlot[];
  open: (ApiTrainingSession & { status: ApiAttendanceStatus; removed: boolean }) | null;
  next: ApiTrainingSession | null;
  history: (ApiTrainingSession & { status: ApiAttendanceStatus })[];
  attended: number;
  total: number;
}

export interface ApiTrainingReport {
  slots: ApiTrainingSlot[];
  sessions: (ApiTrainingSession & {
    marks: { userId: string; status: ApiAttendanceStatus; markedAt: string | null; distanceM: number | null; byManager: boolean; note: string | null }[];
  })[];
  members: { userId: string; name: string; avatarUrl: string | null; attended: number; late: number; total: number }[];
}

// ---------------------------------------------------------------- race day (race locations and arrivals)

/** Where a race starts, as runners see it. */
export interface ApiRaceLocation {
  name: string | null;
  directions: string | null;
  latitude: number;
  longitude: number;
  /** Google Maps directions (opens the app on phones). */
  mapsUrl: string;
}

export type ApiCheckInWindowState = "NOT_YET_OPEN" | "OPEN" | "CLOSED";

export interface ApiCheckInWindow {
  opensAt: string;
  closesAt: string;
  state: ApiCheckInWindowState;
}

export interface ApiRaceDayRace {
  registrationId: string;
  registrationNumber: string;
  bibNumber: string | null;
  category: { id: string; distance: string; title: string; startTime: string; cutoffMinutes: number };
  /** The location of the race this entry is for (null until the organisers set it). */
  location: (ApiRaceLocation & { checkInRadiusM: number }) | null;
  window: ApiCheckInWindow;
  arrival: { arrivedAt: string; method: "GPS" | "STAFF"; distanceM: number | null } | null;
}

export interface ApiRaceDayMine {
  raceDate: string;
  races: ApiRaceDayRace[];
}

export type ApiRaceDayCheckInResult =
  | { status: "ARRIVED"; distanceM: number; arrivedAt: string }
  | { status: "ALREADY"; arrivedAt: string }
  | { status: "TOO_FAR"; distanceM: number; radiusM: number }
  | { status: "IMPRECISE"; accuracyM: number };

export type ApiArrivalFilter = "all" | "arrived" | "missing";

export interface ApiArrivalRunner {
  registrationId: string;
  registrationNumber: string;
  bibNumber: string | null;
  name: string;
  email: string;
  phone: string | null;
  category: { id: string; distance: string; title: string };
  arrival: {
    id: string;
    method: "GPS" | "STAFF";
    arrivedAt: string;
    distanceM: number | null;
    accuracyM: number | null;
    markedBy: string | null;
    note: string | null;
  } | null;
}

export interface ApiArrivalList {
  raceDate: string;
  page: number;
  pageSize: number;
  total: number;
  summary: {
    categoryId: string;
    distance: string;
    title: string;
    location: ApiRaceLocation | null;
    window: ApiCheckInWindow;
    paid: number;
    arrived: number;
  }[];
  runners: ApiArrivalRunner[];
}
