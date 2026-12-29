/**
 * Expo vendor rules shared by the registration form, the vendor portal and the admin console.
 * Mirror of backend/src/common/constants/vendors.ts — change both together (the API enforces them).
 */
import { EVENT, formatDate } from "@/lib/event";

/** Default move-in: the day before the first expo day, 10 AM – 6 PM (provisional until the handbook is out). */
export function defaultMoveInLabel(): string {
  const first = new Date(`${EVENT.expo.days[0].date}T00:00:00+05:30`);
  return `${formatDate(new Date(first.getTime() - 86_400_000))}, 10:00 AM – 6:00 PM`;
}

export const OTHER_VENDOR_CATEGORY = "Other";

/** [value stored in the database, label shown to people]. */
export const VENDOR_CATEGORY_OPTIONS: ReadonlyArray<readonly [string, string]> = [
  ["Running Apparel & Shoes", "Running Apparel & Footwear"],
  ["Sports Nutrition & Energy", "Sports Nutrition, Supplements & Bars"],
  ["Healthy Food & Refreshments", "Healthy Food, Salads & Juices"],
  ["Street Food & Snacks", "Street Food & Local Snacks (Litti-Chokha etc.)"],
  ["Beverages, Tea & Coffee", "Beverages, Tea, Coffee & Hydration"],
  ["Sports Tech & Wearables", "Sports Tech, GPS Watches & Audio"],
  ["Physiotherapy & Recovery", "Physiotherapy, Massage & Taping"],
  ["Health, Fitness & Wellness", "Health, Fitness, Yoga & Wellness"],
  ["Bihar Handicrafts & Souvenirs", "Local Heritage, Silk & Handicrafts"],
  ["Books, Art & Photography", "Books, Art & Photography"],
  ["Travel, Hotels & Tourism", "Travel, Hotels & Tourism"],
  ["Banking, Insurance & Finance", "Banking, Insurance & Finance"],
  ["NGO & Social Cause", "NGO & Social Cause"],
  [OTHER_VENDOR_CATEGORY, "Other (tell us what you sell)"],
];

export const FOOD_VENDOR_CATEGORIES: readonly string[] = [
  "Sports Nutrition & Energy",
  "Healthy Food & Refreshments",
  "Street Food & Snacks",
  "Beverages, Tea & Coffee",
];

export const VENDOR_STALL_SIZE_OPTIONS: ReadonlyArray<readonly [string, string]> = [
  ["Standard Expo Stall (3x3m)", "Standard Expo Stall (3m × 3m)"],
  ["Double Premium Stall (6x3m)", "Double Premium Stall (6m × 3m)"],
  ["Outdoor Food Kiosk Space", "Outdoor Food Kiosk / Truck Bay"],
];

export const FOOD_STALL_SIZES: readonly string[] = ["Outdoor Food Kiosk Space"];

export const FSSAI_PATTERN = /^\d{14}$/;

export function isFoodVendor(category: string | null | undefined, size?: string | null): boolean {
  return FOOD_VENDOR_CATEGORIES.includes(category ?? "") || FOOD_STALL_SIZES.includes(size ?? "");
}

/** "Other — Yoga mats" for display; the plain label otherwise (old free-text values pass through). */
export function vendorCategoryLabel(category: string | null | undefined, other?: string | null): string {
  if (!category) return "—";
  if (category === OTHER_VENDOR_CATEGORY) return other ? `Other — ${other}` : "Other";
  return VENDOR_CATEGORY_OPTIONS.find(([v]) => v === category)?.[1] ?? category;
}

export const STALL_ORDER_STATUS_LABEL: Record<string, string> = {
  PAID: "Paid",
  REFUND_DUE: "Refund due",
  REFUNDED: "Refunded",
  CREATED: "Not completed",
};

export const VENDOR_STATUS_LABEL: Record<string, string> = {
  pending: "Pending approval",
  approved: "Approved — book a stall",
  stall_allocated: "Stall allocated",
  rejected: "Not approved",
};

// ------------------------------------------------------------------ products, review and holds

/** [value, label] — mirror of VENDOR_PRODUCT_KINDS in the API. */
export const VENDOR_PRODUCT_KIND_OPTIONS: ReadonlyArray<readonly [string, string]> = [
  ["FOOD", "Cooked food / snacks"],
  ["DRINK", "Drinks"],
  ["PACKAGED_FOOD", "Packaged food & supplements"],
  ["APPAREL", "Clothing & footwear"],
  ["GEAR", "Sports gear & gadgets"],
  ["HANDMADE", "Handmade / handicraft"],
  ["SERVICE", "Service (massage, photos, info)"],
  ["OTHER", "Other"],
];
export const FOOD_PRODUCT_KINDS: readonly string[] = ["FOOD", "DRINK", "PACKAGED_FOOD"];
export const productKindLabel = (kind: string) => VENDOR_PRODUCT_KIND_OPTIONS.find(([v]) => v === kind)?.[1] ?? kind;

export const PRODUCT_LIST_STATUS_LABEL: Record<string, string> = {
  DRAFT: "Not sent yet",
  SUBMITTED: "Waiting for review",
  APPROVED: "Approved",
  CHANGES_REQUESTED: "Changes requested",
  REJECTED: "Not approved",
};
export const PRODUCT_LIST_STATUS_TONE: Record<string, "neutral" | "info" | "success" | "warning" | "error"> = {
  DRAFT: "neutral",
  SUBMITTED: "info",
  APPROVED: "success",
  CHANGES_REQUESTED: "warning",
  REJECTED: "error",
};
export const PRODUCT_STATUS_LABEL: Record<string, string> = { PENDING: "To review", APPROVED: "Approved", REJECTED: "Not allowed" };

export const STALL_HOLD_LABEL: Record<string, string> = {
  CHECKOUT: "In checkout",
  REVIEW: "Reserved while products are reviewed",
  PAY: "Kept for payment",
};

/** "₹20–30", "₹80", or "" when no price was given. */
export function priceRangeLabel(min: number | null | undefined, max: number | null | undefined): string {
  if (min == null && max == null) return "";
  if (min == null || max == null || min === max) return `₹${(min ?? max)!.toLocaleString("en-IN")}`;
  return `₹${min.toLocaleString("en-IN")}–${max.toLocaleString("en-IN")}`;
}

export const STALL_PAYMENT_WINDOW_HOURS = 12;
export const DEFAULT_MAX_STALL_LIMIT = 2;

export const STALL_INTEREST_STATUS_LABEL: Record<string, string> = {
  PENDING: "Interest sent — pending review",
  APPROVED: "Approved — pay within 12 hrs",
  CONFIRMED: "Confirmed",
  REJECTED: "Not approved",
  WITHDRAWN: "Withdrawn",
  SOLD_TO_OTHER: "Sold to another vendor",
  EXPIRED: "Payment window expired",
  CANCELLED: "Cancelled (no refund)",
};

export const STALL_INTEREST_STATUS_TONE: Record<string, "neutral" | "info" | "success" | "warning" | "error"> = {
  PENDING: "info",
  APPROVED: "warning",
  CONFIRMED: "success",
  REJECTED: "error",
  WITHDRAWN: "neutral",
  SOLD_TO_OTHER: "neutral",
  EXPIRED: "error",
  CANCELLED: "error",
};

export const DOC_REQUEST_STATUS_LABEL: Record<string, string> = {
  REQUESTED: "Upload requested",
  UPLOADED: "Uploaded — pending review",
  VERIFIED: "Verified",
  REJECTED: "Needs re-upload",
};

export const DOC_REQUEST_STATUS_TONE: Record<string, "neutral" | "info" | "success" | "warning" | "error"> = {
  REQUESTED: "warning",
  UPLOADED: "info",
  VERIFIED: "success",
  REJECTED: "error",
};

export const APPEAL_STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending review",
  APPROVED: "Approved",
  REJECTED: "Not approved",
};

export const APPEAL_STATUS_TONE: Record<string, "neutral" | "info" | "success" | "warning" | "error"> = {
  PENDING: "warning",
  APPROVED: "success",
  REJECTED: "error",
};

export function formatCountdown(isoExpiresAt: string | null | undefined, nowMs: number): string {
  if (!isoExpiresAt) return "";
  const diff = new Date(isoExpiresAt).getTime() - nowMs;
  if (diff <= 0) return "Expired";
  const totalSec = Math.floor(diff / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s`;
}
