/**
 * Expo vendor rules shared by registration, the vendor portal, stall release and stall payments.
 * The frontend keeps an identical copy in frontend/src/lib/vendors.ts — change both together.
 */

export const OTHER_VENDOR_CATEGORY = 'Other';

export const VENDOR_CATEGORIES = [
  'Running Apparel & Shoes',
  'Sports Nutrition & Energy',
  'Healthy Food & Refreshments',
  'Street Food & Snacks',
  'Beverages, Tea & Coffee',
  'Sports Tech & Wearables',
  'Physiotherapy & Recovery',
  'Health, Fitness & Wellness',
  'Bihar Handicrafts & Souvenirs',
  'Books, Art & Photography',
  'Travel, Hotels & Tourism',
  'Banking, Insurance & Finance',
  'NGO & Social Cause',
  OTHER_VENDOR_CATEGORY,
] as const;

/** Categories that sell food or drink: an FSSAI registration is mandatory (FSS Act 2006). */
export const FOOD_VENDOR_CATEGORIES: readonly string[] = [
  'Sports Nutrition & Energy',
  'Healthy Food & Refreshments',
  'Street Food & Snacks',
  'Beverages, Tea & Coffee',
];

export const VENDOR_STALL_SIZES = [
  'Standard Expo Stall (3x3m)',
  'Double Premium Stall (6x3m)',
  'Outdoor Food Kiosk Space',
] as const;

/** Sizes that are food spaces whatever the category says. */
export const FOOD_STALL_SIZES: readonly string[] = ['Outdoor Food Kiosk Space'];

/** FSSAI licence / registration numbers are 14 digits. */
export const FSSAI_PATTERN = /^\d{14}$/;

/** How long a vendor's checkout keeps a stall away from other vendors. */
export const STALL_HOLD_MINUTES = 15;

export const STALL_ORDER_STATUS = {
  CREATED: 'CREATED',
  PAID: 'PAID',
  REFUND_DUE: 'REFUND_DUE',
  REFUNDED: 'REFUNDED',
} as const;

/** Booked into the payment ledger as this "distance" so stall money never mixes with race categories. */
export const EXPO_STALL_LEDGER_LABEL = 'EXPO STALL';

export function isFoodVendor(category: string | null | undefined, size?: string | null): boolean {
  return FOOD_VENDOR_CATEGORIES.includes(category ?? '') || FOOD_STALL_SIZES.includes(size ?? '');
}

/** A stall with no allowed category is open to everyone; otherwise the vendor's category must match. */
export function categoryAllowed(allowedCategory: string | null | undefined, vendorCategory: string | null | undefined): boolean {
  const allowed = (allowedCategory ?? '').trim();
  return !allowed || allowed.toLowerCase() === (vendorCategory ?? '').trim().toLowerCase();
}

// ------------------------------------------------------------------ products, review and messages

/** What a vendor can list. The frontend keeps the same list (frontend/src/lib/vendors.ts). */
export const VENDOR_PRODUCT_KINDS = ['FOOD', 'DRINK', 'PACKAGED_FOOD', 'APPAREL', 'GEAR', 'HANDMADE', 'SERVICE', 'OTHER'] as const;
export type VendorProductKind = (typeof VENDOR_PRODUCT_KINDS)[number];
/** Kinds that are food or drink: the vendor needs an FSSAI number to sell them. */
export const FOOD_PRODUCT_KINDS: readonly string[] = ['FOOD', 'DRINK', 'PACKAGED_FOOD'];

export const PRODUCT_LIST_STATUS = {
  DRAFT: 'DRAFT',
  SUBMITTED: 'SUBMITTED',
  APPROVED: 'APPROVED',
  CHANGES_REQUESTED: 'CHANGES_REQUESTED',
  REJECTED: 'REJECTED',
} as const;

export const PRODUCT_STATUS = { PENDING: 'PENDING', APPROVED: 'APPROVED', REJECTED: 'REJECTED' } as const;

export const MAX_VENDOR_PRODUCTS = 40;

/** Why a stall is held for a vendor. */
export const STALL_HOLD_KIND = { CHECKOUT: 'CHECKOUT', REVIEW: 'REVIEW', PAY: 'PAY' } as const;
/** A stall picked with the product list stays reserved this long while the organisers review it. */
export const STALL_REVIEW_HOLD_HOURS = 72;
/** After the list is approved, the reserved stall is kept this long for the vendor to pay. */
export const STALL_PAY_HOLD_HOURS = 12;

/** Default cap on active stall interests + confirmed stalls per vendor (increased via approved appeal). */
export const DEFAULT_MAX_STALL_LIMIT = 2;

export const STALL_INTEREST_STATUS = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  CONFIRMED: 'CONFIRMED',
  REJECTED: 'REJECTED',
  WITHDRAWN: 'WITHDRAWN',
  SOLD_TO_OTHER: 'SOLD_TO_OTHER',
  EXPIRED: 'EXPIRED',
  CANCELLED: 'CANCELLED',
} as const;

export const ACTIVE_INTEREST_STATUSES: readonly string[] = [
  STALL_INTEREST_STATUS.PENDING,
  STALL_INTEREST_STATUS.APPROVED,
];

/** Products are locked only once payment is done and the stall is booked (CONFIRMED). */
export const LOCKING_PRODUCT_INTEREST_STATUSES: readonly string[] = [
  STALL_INTEREST_STATUS.CONFIRMED,
];

export const STALL_APPEAL_STATUS = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;

export const DOC_REQUEST_STATUS = {
  REQUESTED: 'REQUESTED',
  UPLOADED: 'UPLOADED',
  VERIFIED: 'VERIFIED',
  REJECTED: 'REJECTED',
} as const;
