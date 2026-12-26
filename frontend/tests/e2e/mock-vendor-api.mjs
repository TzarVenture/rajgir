// In-memory vendor API for the vendor products e2e test: the vendor's dashboard, stalls, product list, review
// submission with a stall reservation, messages and the stall payment gate; and the organisers' side (vendor list,
// vendor record, product review, stall inventory and stall edits). It follows the backend's rules closely enough to
// drive the real pages: version checks, staff-only notes hidden from the vendor, a SYSTEM line for every decision.
import { randomUUID } from "node:crypto";

export const VENDOR_USER_ID = "u-vendor";
export const VENDOR_ID = "3a4b5c6d-7e8f-4a0b-9c1d-2e3f4a5b6c7d";
export const STALL_A = "4b5c6d7e-8f9a-4b1c-8d2e-3f4a5b6c7d8e";
export const STALL_B = "5c6d7e8f-9a0b-4c2d-9e3f-4a5b6c7d8e9f";

const identity = { firstName: "Kiran", lastName: "Stall", fullName: "Kiran Stall", email: "vendor@example.com", phone: "9876543219" };
const now = () => new Date().toISOString();
const later = (row) => new Date(Math.max(Date.now(), new Date(row ?? 0).getTime() + 1)).toISOString();
const H = 3_600_000;

let store;
export function resetVendor() {
  store = {
    profile: {
      id: VENDOR_ID, userId: VENDOR_USER_ID, businessName: "Kiran Chai Point", stallCategory: "Beverages, Tea & Coffee", categoryOther: null,
      stallSize: "Standard Expo Stall (3x3m)", fssaiNumber: "12345678901234", electricPowerRequired: true, status: "approved",
      stallNumber: null, expoZone: null, moveInSlot: null, adminNotes: null, allocatedAt: null, hasFssaiDocument: false, complianceVerifiedAt: null,
      complianceNote: null, submittedAt: "2026-12-01T00:00:00.000Z",
      productsStatus: "DRAFT", productsSubmittedAt: null, productsReviewedAt: null, productsReviewedBy: null, productsReviewNote: null,
      productsUpdatedAt: "2026-12-01T00:00:00.000Z", staffLastReadAt: null, vendorLastReadAt: null,
    },
    stalls: [
      { id: STALL_A, stallNumber: "F-01", expoZone: "Food Court", stallSize: "Standard Expo Stall (3x3m)", allowedCategory: null, fee: 5000, powerFee: 500, moveInSlot: "20 Nov, 10 AM", notes: null, status: "AVAILABLE", vendorId: null, allocatedAt: null, heldByVendorId: null, heldUntil: null, holdKind: null, updatedAt: "2026-12-01T00:00:00.000Z" },
      { id: STALL_B, stallNumber: "F-02", expoZone: "Food Court", stallSize: "Standard Expo Stall (3x3m)", allowedCategory: null, fee: 4000, powerFee: null, moveInSlot: null, notes: null, status: "AVAILABLE", vendorId: null, allocatedAt: null, heldByVendorId: null, heldUntil: null, holdKind: null, updatedAt: "2026-12-01T00:00:00.000Z" },
    ],
    products: [],
    messages: [],
    orders: [],
    adminAlerts: [],
    vendorAlerts: [],
  };
  return store;
}
resetVendor();
export const vendorStore = () => store;

const p = () => store.profile;
const sys = (body, internal = false) => store.messages.push({ id: randomUUID(), vendorId: VENDOR_ID, authorRole: "SYSTEM", authorName: null, body, internal, createdAt: now() });
const touch = () => {
  const v = p();
  v.productsStatus = v.productsStatus === "SUBMITTED" ? "SUBMITTED" : "DRAFT";
  v.productsUpdatedAt = later(v.productsUpdatedAt);
};
const held = () => store.stalls.find((s) => s.heldByVendorId === VENDOR_ID && !s.vendorId && s.heldUntil && new Date(s.heldUntil) > new Date());
const live = (s) => !s.vendorId && s.heldUntil && new Date(s.heldUntil) > new Date();
const stallView = (s) => ({
  ...s,
  eligible: true,
  matchesRequestedSize: s.stallSize === p().stallSize,
  heldByMe: s.heldByVendorId === VENDOR_ID && live(s),
  powerAvailable: s.powerFee != null,
  total: s.fee + (p().electricPowerRequired ? s.powerFee ?? 0 : 0),
});

export function vendorRoutes({ req, path, body, user, send }) {
  const m = req.method;
  const isVendor = user?.id === VENDOR_USER_ID;
  const isAdmin = user?.role === "SUPER_ADMIN";
  const reply = (status, payload) => (send(status, payload), true);
  const v = p();

  // ---------- Vendor ----------
  if (isVendor && path === "/partners/dashboard") return reply(200, { role: "VENDOR", accountStatus: "ACTIVE", identity, profile: v });
  if (isVendor && path === "/partners/vendor/stalls") {
    return reply(200, {
      vendorStatus: v.status, accountStatus: "ACTIVE",
      vendor: { businessName: v.businessName, stallCategory: v.stallCategory, categoryOther: null, stallSize: v.stallSize, isFood: true, fssaiNumber: v.fssaiNumber, hasFssaiDocument: false, complianceVerifiedAt: null, electricPowerRequired: v.electricPowerRequired, productsStatus: v.productsStatus },
      allocatedStall: store.stalls.find((s) => s.vendorId === VENDOR_ID) ?? null,
      availableStalls: store.stalls.filter((s) => s.status === "AVAILABLE" && !s.vendorId && (!live(s) || s.heldByVendorId === VENDOR_ID)).map(stallView),
    });
  }
  if (isVendor && path === "/partners/vendor/orders") return reply(200, store.orders);
  if (isVendor && path === "/partners/vendor/products" && m === "GET") {
    const h = held();
    const unreadMessages = store.messages.filter((x) => !x.internal && x.authorRole !== "VENDOR" && (!v.vendorLastReadAt || x.createdAt > v.vendorLastReadAt)).length;
    return reply(200, {
      vendorStatus: v.status, status: v.productsStatus, submittedAt: v.productsSubmittedAt, reviewedAt: v.productsReviewedAt, reviewNote: v.productsReviewNote,
      version: v.productsUpdatedAt, canPay: v.productsStatus === "APPROVED", needsFssai: false, maxProducts: 40, products: store.products,
      heldStall: h ? { id: h.id, stallNumber: h.stallNumber, expoZone: h.expoZone, fee: h.fee, powerFee: h.powerFee, holdKind: h.holdKind, heldUntil: h.heldUntil } : null,
      allocatedStall: null, unreadMessages,
    });
  }
  if (isVendor && path === "/partners/vendor/products" && m === "POST") {
    const row = { id: randomUUID(), vendorId: VENDOR_ID, priceMin: null, priceMax: null, ...body, status: "PENDING", reviewNote: null, createdAt: now(), updatedAt: now() };
    store.products.push(row);
    touch();
    return reply(201, { product: row, status: v.productsStatus });
  }
  if (isVendor && path === "/partners/vendor/products/submit" && m === "POST") {
    if (!store.products.length) return reply(400, { message: "Add at least one product before sending your list." });
    if (v.productsStatus === "APPROVED") return reply(400, { message: "Your product list is already approved." });
    let reserved = null;
    if (body.stallId) {
      const s = store.stalls.find((x) => x.id === body.stallId);
      if (!s) return reply(404, { message: "Stall not found." });
      if (v.electricPowerRequired && s.powerFee == null) return reply(400, { message: `Stall ${s.stallNumber} has no power point. Pick a stall with power, or untick "Electricity needed" on your business profile.` });
      if (live(s) && s.heldByVendorId !== VENDOR_ID) return reply(409, { message: `Another vendor is holding stall ${s.stallNumber}. Pick another stall.` });
      Object.assign(s, { heldByVendorId: VENDOR_ID, heldUntil: new Date(Date.now() + 72 * H).toISOString(), holdKind: "REVIEW", updatedAt: later(s.updatedAt) });
      reserved = { stallNumber: s.stallNumber, expoZone: s.expoZone, heldUntil: s.heldUntil };
    }
    const was = v.productsStatus === "SUBMITTED";
    Object.assign(v, { productsStatus: "SUBMITTED", productsSubmittedAt: was ? v.productsSubmittedAt : now(), productsUpdatedAt: later(v.productsUpdatedAt) });
    if (!was) {
      sys(`${v.businessName} sent ${store.products.length} product(s) for review${reserved ? ` and reserved stall ${reserved.stallNumber}` : ""}.`);
      store.adminAlerts.push(`Products to review: ${v.businessName}`);
    }
    return reply(200, { status: "SUBMITTED", reserved });
  }
  const pm = path.match(/^\/partners\/vendor\/products\/([^/]+)$/);
  if (isVendor && pm) {
    const row = store.products.find((x) => x.id === pm[1]);
    if (!row) return reply(404, { message: "Product not found." });
    if (m === "DELETE") {
      store.products.splice(store.products.indexOf(row), 1);
      touch();
      return reply(200, { deleted: true, status: v.productsStatus });
    }
    Object.assign(row, body, { status: "PENDING", reviewNote: null, updatedAt: now() });
    touch();
    return reply(200, { product: row, status: v.productsStatus });
  }
  if (isVendor && path === "/partners/vendor/messages" && m === "GET") {
    v.vendorLastReadAt = now();
    return reply(200, { vendorId: VENDOR_ID, businessName: v.businessName, messages: store.messages.filter((x) => !x.internal).map(({ internal, ...x }) => x) });
  }
  if (isVendor && path === "/partners/vendor/messages" && m === "POST") {
    const msg = { id: randomUUID(), vendorId: VENDOR_ID, authorRole: "VENDOR", authorName: identity.fullName, body: body.body, internal: false, createdAt: now() };
    store.messages.push(msg);
    store.adminAlerts.push(`Message from ${v.businessName}`);
    return reply(201, msg);
  }
  if (isVendor && path === "/payments/vendor/stall-order" && m === "POST") {
    if (v.productsStatus !== "APPROVED") return reply(400, { message: "The organisers must approve your product list before you can pay for a stall. Add your products under My products and send them for review." });
    const s = store.stalls.find((x) => x.id === body.stallId);
    if (v.electricPowerRequired && s.powerFee == null) return reply(400, { message: `Stall ${s.stallNumber} has no power point.` });
    const amountPaise = (s.fee + (v.electricPowerRequired ? s.powerFee ?? 0 : 0)) * 100;
    store.orders.push({ stallId: s.id, amountPaise });
    return reply(200, { orderId: `order_${store.orders.length}`, amountPaise, currency: "INR", keyId: "rzp_test", stallId: s.id, stallNumber: s.stallNumber, holdExpiresAt: s.heldUntil ?? now(), prefill: { name: identity.fullName, email: identity.email, contact: identity.phone } });
  }

  // ---------- Staff ----------
  if (!isAdmin) return false;
  if (path === "/admin/applications" && m === "GET") {
    return reply(200, {
      corporates: [], schools: [], sponsors: [], tourism: [], teams: [],
      vendors: [{ ...v, contact: identity, accountStatus: "ACTIVE", paidStallOrders: 0, refundDueOrders: 0, productCount: store.products.length, productsApproved: store.products.filter((x) => x.status === "APPROVED").length, unreadMessages: store.messages.filter((x) => x.authorRole === "VENDOR" && (!v.staffLastReadAt || x.createdAt > v.staffLastReadAt)).length }],
    });
  }
  if (path === "/admin/stalls" && m === "GET") {
    return reply(200, store.stalls.map((s) => ({ ...s, vendor: null, inCheckout: live(s) && s.holdKind === "CHECKOUT", holdState: live(s) ? s.holdKind : null, heldBy: live(s) ? { id: VENDOR_ID, businessName: v.businessName, productsStatus: v.productsStatus } : null })));
  }
  if (path === `/admin/vendors/${VENDOR_ID}` && m === "GET") {
    const unreadBeforeOpen = store.messages.filter((x) => x.authorRole === "VENDOR" && (!v.staffLastReadAt || x.createdAt > v.staffLastReadAt)).length;
    v.staffLastReadAt = now();
    return reply(200, {
      vendor: { ...v, accountStatus: "ACTIVE", productsVersion: v.productsUpdatedAt, user: { ...identity, status: "ACTIVE" }, expoStall: null, products: store.products, messages: store.messages },
      heldStall: held() ?? null, orders: [], unreadBeforeOpen,
    });
  }
  if (path === `/admin/vendors/${VENDOR_ID}/messages` && m === "POST") {
    const msg = { id: randomUUID(), vendorId: VENDOR_ID, authorRole: "STAFF", authorName: "Expo desk", body: body.body, internal: Boolean(body.internal), createdAt: now() };
    store.messages.push(msg);
    if (!msg.internal) store.vendorAlerts.push("New message from the expo desk");
    return reply(201, msg);
  }
  if (path === `/admin/vendors/${VENDOR_ID}/products/review` && m === "POST") {
    if (body.version && body.version !== v.productsUpdatedAt) return reply(409, { message: "This product list was changed after you opened it. Reload to see the latest version." });
    if (body.decision !== "APPROVE" && !body.note) return reply(400, { message: "Tell the vendor what to change." });
    const decisions = new Map((body.items ?? []).map((i) => [i.id, i]));
    for (const row of store.products) {
      const d = decisions.get(row.id);
      row.status = body.decision === "REJECT" ? "REJECTED" : d?.status ?? (body.decision === "APPROVE" ? "APPROVED" : row.status);
      if (d) row.reviewNote = d.note ?? null;
    }
    const approved = store.products.filter((x) => x.status === "APPROVED").length;
    const status = body.decision === "APPROVE" ? "APPROVED" : body.decision === "CHANGES" ? "CHANGES_REQUESTED" : "REJECTED";
    Object.assign(v, { productsStatus: status, productsReviewedAt: now(), productsReviewedBy: "admin@example.com", productsReviewNote: body.note ?? null, productsUpdatedAt: later(v.productsUpdatedAt) });
    const h = held();
    if (h && status === "APPROVED") Object.assign(h, { holdKind: "PAY", heldUntil: new Date(Date.now() + 48 * H).toISOString() });
    if (h && status === "REJECTED") Object.assign(h, { holdKind: null, heldUntil: null, heldByVendorId: null });
    const rejected = store.products.filter((x) => x.status === "REJECTED").map((x) => x.name);
    sys(status === "APPROVED" ? `Product list approved (${approved} item(s))${rejected.length ? `; not allowed: ${rejected.join(", ")}` : ""}.` : status === "CHANGES_REQUESTED" ? `Changes requested to the product list: ${body.note}` : `Product list rejected: ${body.note}`);
    store.vendorAlerts.push(status);
    return reply(200, { status, approved, rejected: rejected.length });
  }
  const sm = path.match(/^\/admin\/stalls\/([^/]+)$/);
  if (sm && m === "PATCH") {
    const s = store.stalls.find((x) => x.id === sm[1]);
    if (!s) return reply(404, { message: "Expo stall not found" });
    if (body.version && body.version !== s.updatedAt) return reply(409, { message: "This stall was changed by someone else after you opened it. Reload to see the latest version." });
    const { version, ...rest } = body;
    const priceChanged = (rest.fee !== undefined && rest.fee !== s.fee) || (rest.powerFee !== undefined && rest.powerFee !== s.powerFee);
    Object.assign(s, rest, { updatedAt: later(s.updatedAt) });
    if (priceChanged && live(s) && s.heldByVendorId === VENDOR_ID) {
      sys(`The price of stall ${s.stallNumber} you are holding changed to ₹${s.fee.toLocaleString("en-IN")}.`);
      store.vendorAlerts.push(`Stall ${s.stallNumber} changed`);
    }
    return reply(200, s);
  }
  return false;
}
