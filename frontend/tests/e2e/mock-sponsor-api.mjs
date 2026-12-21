// In-memory sponsor API for the sponsor portal e2e test: the sponsor's dashboard, offers and giveaways,
// and the admin review endpoints. It follows the backend's rules (own items only, approved items locked,
// editing a rejected item re-submits it) closely enough to drive the real Next.js pages and server actions.
import { randomUUID } from "node:crypto";

export const SPONSOR_USER_ID = "u-sponsor-live";

let store;
export function resetSponsor() {
  store = {
    profile: {
      id: "sp-live", userId: SPONSOR_USER_ID, brandName: "Amrit Waters", industry: "Beverages", tierInterest: "Hydration Partner",
      budgetBand: "₹10L - ₹25L", brandWebsite: "https://amrit.example", proposalDeliverables: null, status: "approved", submittedAt: "2026-12-01T00:00:00Z",
    },
    offers: [],
    giveaways: [],
    /** Every write, in order, so the test can check what the pages sent. */
    log: [],
  };
  return store;
}
resetSponsor();
export const sponsorStore = () => store;

const now = () => new Date().toISOString();
const identity = { firstName: "Riya", lastName: "Brand", fullName: "Riya Brand", email: "brand@example.com", phone: "9876543217" };
const decide = { approve: "APPROVED", discuss: "IN_DISCUSSION", reject: "REJECTED" };

export function sponsorRoutes({ req, path, body, user, send }) {
  const isSponsor = user?.id === SPONSOR_USER_ID;
  const isAdmin = user?.role === "SUPER_ADMIN";
  const m = path.match(/^\/partners\/sponsor\/(offers|giveaways)(?:\/([^/]+))?$/);

  if (path === "/partners/dashboard" && isSponsor) return send(200, { role: "SPONSOR", accountStatus: "ACTIVE", identity, profile: store.profile }), true;
  if (path === "/partners/profile" && req.method === "PATCH" && isSponsor) {
    store.log.push({ op: "profile", body });
    if (store.profile.status === "approved" && body.proposalDeliverables !== undefined && (body.proposalDeliverables.trim() || null) !== store.profile.proposalDeliverables) {
      return send(400, { statusCode: 400, message: "Your proposal was approved and is now locked." }), true;
    }
    if (body.businessName) store.profile.brandName = body.businessName;
    return send(200, { success: true, identity, profile: store.profile }), true;
  }
  if (path === "/partners/sponsor/submissions" && isSponsor) {
    return send(200, { sponsorStatus: store.profile.status, offers: [...store.offers].reverse(), giveaways: [...store.giveaways].reverse() }), true;
  }
  if (m && isSponsor) {
    const list = m[1] === "offers" ? store.offers : store.giveaways;
    const id = m[2];
    if (!id && req.method === "POST") {
      const row = { id: randomUUID(), sponsorId: store.profile.id, status: "PENDING", adminNote: null, reviewedAt: null, isActive: true, createdAt: now(), updatedAt: now(), ...body };
      if (row.couponCode) row.couponCode = String(row.couponCode).toUpperCase();
      list.push(row);
      store.log.push({ op: `create-${m[1]}`, body });
      return send(201, row), true;
    }
    const row = list.find((r) => r.id === id);
    if (!row) return send(404, { statusCode: 404, message: "Not found." }), true;
    if (req.method === "PATCH") {
      if (row.status === "APPROVED" && Object.keys(body).some((k) => k !== "isActive")) return send(400, { statusCode: 400, message: "Approved items cannot be edited." }), true;
      Object.assign(row, body, row.status === "REJECTED" ? { status: "PENDING", adminNote: null } : {}, { updatedAt: now() });
      store.log.push({ op: `update-${m[1]}`, id, body });
      return send(200, row), true;
    }
    if (req.method === "DELETE") {
      if (row.status === "APPROVED") return send(400, { statusCode: 400, message: "Approved items cannot be deleted." }), true;
      list.splice(list.indexOf(row), 1);
      store.log.push({ op: `delete-${m[1]}`, id });
      return send(200, { success: true }), true;
    }
  }

  // Admin side.
  if (path === "/admin/sponsor-submissions" && isAdmin) {
    const withBrand = (r) => ({ ...r, brandName: store.profile.brandName, tierInterest: store.profile.tierInterest, contact: identity });
    return send(200, { offers: store.offers.map(withBrand), giveaways: store.giveaways.map(withBrand) }), true;
  }
  const r = path.match(/^\/admin\/sponsor-(offers|giveaways)\/([^/]+)(\/review)?$/);
  if (r && isAdmin) {
    const list = r[1] === "offers" ? store.offers : store.giveaways;
    const row = list.find((x) => x.id === r[2]);
    if (!row) return send(404, { statusCode: 404, message: "Not found." }), true;
    if (r[3] && req.method === "POST") {
      Object.assign(row, { status: decide[body.decision], adminNote: body.note?.trim() || null, reviewedAt: now() }, body.isActive !== undefined ? { isActive: body.isActive } : {});
      store.log.push({ op: `review-${r[1]}`, id: row.id, body });
      return send(200, row), true;
    }
    if (!r[3] && req.method === "DELETE") {
      list.splice(list.indexOf(row), 1);
      store.log.push({ op: `admin-delete-${r[1]}`, id: row.id });
      return send(200, { success: true }), true;
    }
  }
  return false;
}
