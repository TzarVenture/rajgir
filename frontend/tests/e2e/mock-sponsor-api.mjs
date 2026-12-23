// In-memory sponsor API for the sponsor portal e2e test: the sponsor's dashboard, offers and giveaways,
// and the admin review endpoints. It follows the backend's rules (own items only, approved items locked,
// editing a rejected item re-submits it) closely enough to drive the real Next.js pages and server actions.
import { randomUUID } from "node:crypto";

export const SPONSOR_USER_ID = "u-sponsor-live";

let store;
export function resetSponsor() {
  store = {
    profile: {
      id: "5b0c2a3e-1d4f-4e6a-9b7c-2f8e1a0d3c51", userId: SPONSOR_USER_ID, brandName: "Amrit Waters", industry: "Beverages", tierInterest: "Hydration Partner",
      budgetBand: "₹10L - ₹25L", brandWebsite: "https://amrit.example", proposalDeliverables: null, status: "approved", submittedAt: "2026-12-01T00:00:00Z",
    },
    offers: [],
    giveaways: [],
    // The deal: versioned terms, messages (with staff-only notes), payment requests and the checklist.
    terms: [],
    messages: [],
    payments: [],
    deliverables: [],
    orders: 0,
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

const inr = (n) => `₹${Number(n).toLocaleString("en-IN")}`;
const sys = (body, topic = "GENERAL", refId = null) =>
  store.messages.push({ id: randomUUID(), sponsorId: store.profile.id, authorId: null, authorName: "Rajgir Marathon", authorType: "SYSTEM", internal: false, body, topic, refId, createdAt: now() });
const today = () => new Date().toISOString().slice(0, 10);
const paymentView = (p) => ({ ...p, overdue: p.status === "REQUESTED" && !!p.dueDate && p.dueDate < today(), refundDue: [] });
function summary() {
  const accepted = store.terms.find((t) => t.status === "ACCEPTED");
  const open = store.payments.filter((p) => p.status === "REQUESTED");
  return {
    agreedInr: accepted?.amountInr ?? null,
    paidInr: store.payments.filter((p) => p.status === "PAID").reduce((a, p) => a + p.amountInr, 0),
    requestedInr: open.reduce((a, p) => a + p.amountInr, 0),
    overdueCount: open.filter((p) => p.dueDate && p.dueDate < today()).length,
    openRequests: open.length,
  };
}
function stage() {
  const st = store.profile.status;
  if (st === "rejected") return "REJECTED";
  if (st !== "approved" && st !== "discussion") return "APPLICATION_PENDING";
  const latest = [...store.terms].sort((a, b) => b.version - a.version)[0];
  const accepted = store.terms.some((t) => t.status === "ACCEPTED");
  if (!latest) return "NEGOTIATING";
  if (latest.status === "SENT") return accepted ? "REVISION_SENT" : "TERMS_SENT";
  if (latest.status === "CHANGES_REQUESTED") return "CHANGES_REQUESTED";
  return accepted ? "AGREED" : "NEGOTIATING";
}
function deal(staff) {
  const terms = [...store.terms].sort((a, b) => b.version - a.version);
  return {
    stage: stage(),
    unread: 0,
    terms,
    messages: store.messages.filter((m) => staff || !m.internal),
    payments: store.payments.map(paymentView).reverse(),
    deliverables: store.deliverables,
    summary: summary(),
    acceptedVersion: terms.find((t) => t.status === "ACCEPTED")?.version ?? null,
  };
}
const stale = (row, version) => version && row.updatedAt !== version;

export function sponsorRoutes({ req, path, body, user, send }) {
  const isSponsor = user?.id === SPONSOR_USER_ID;
  const isAdmin = user?.role === "SUPER_ADMIN";

  // ---------- Sponsor deal (sponsor side) ----------
  if (isSponsor && path === "/partners/sponsor/deal" && req.method === "GET") {
    const p = store.profile;
    return send(200, { sponsor: { id: p.id, brandName: p.brandName, tierInterest: p.tierInterest, budgetBand: p.budgetBand, status: p.status, decisionNote: p.decisionNote ?? null }, ...deal(false) }), true;
  }
  if (isSponsor && path === "/partners/sponsor/deal/checklist") return send(200, store.deliverables), true;
  if (isSponsor && path === "/partners/sponsor/payments") {
    return send(200, { sponsor: { brandName: store.profile.brandName, status: store.profile.status }, payments: store.payments.map(paymentView).reverse(), summary: summary() }), true;
  }
  if (isSponsor && path === "/partners/sponsor/deal/messages" && req.method === "POST") {
    const m = { id: randomUUID(), sponsorId: store.profile.id, authorId: SPONSOR_USER_ID, authorName: "Riya Brand (Amrit Waters)", authorType: "SPONSOR", internal: false, body: body.body, topic: body.topic ?? "GENERAL", refId: body.refId ?? null, createdAt: now() };
    store.messages.push(m);
    store.log.push({ op: "sponsor-message", body });
    return send(201, m), true;
  }
  const tm = path.match(/^\/partners\/sponsor\/deal\/terms\/([^/]+)\/(accept|request-changes)$/);
  if (isSponsor && tm && req.method === "POST") {
    const t = store.terms.find((x) => x.id === tm[1]);
    if (!t) return send(404, { statusCode: 404, message: "These terms were not found." }), true;
    if (t.status !== "SENT") return send(409, { statusCode: 409, message: "These terms are no longer open. Reload to see the latest version." }), true;
    if (tm[2] === "accept") {
      store.terms.forEach((x) => x.status === "ACCEPTED" && (x.status = "SUPERSEDED"));
      Object.assign(t, { status: "ACCEPTED", respondedAt: now(), responseNote: body.note ?? null, updatedAt: now() });
      const have = new Set(store.deliverables.map((d) => d.title.toLowerCase()));
      for (const line of t.inclusions.split("\n").map((l) => l.replace(/^\s*[-*•]\s*/, "").trim()).filter((l) => l.length > 1)) {
        if (have.has(line.toLowerCase())) continue;
        have.add(line.toLowerCase());
        store.deliverables.push({ id: randomUUID(), sponsorId: store.profile.id, title: line, details: null, owner: "ORGANISER", dueDate: null, status: "TODO", proofUrl: null, termsVersion: t.version, sortOrder: store.deliverables.length + 1, updatedAt: now() });
      }
      sys(`Amrit Waters accepted terms v${t.version}: ${t.tier}, ${inr(t.amountInr)}.`, "TERMS", t.id);
      store.log.push({ op: "accept-terms", id: t.id });
      return send(200, { success: true, version: t.version, deliverablesAdded: store.deliverables.length }), true;
    }
    Object.assign(t, { status: "CHANGES_REQUESTED", respondedAt: now(), responseNote: body.note, updatedAt: now() });
    store.messages.push({ id: randomUUID(), sponsorId: store.profile.id, authorId: SPONSOR_USER_ID, authorName: "Riya Brand (Amrit Waters)", authorType: "SPONSOR", internal: false, body: `Asked for changes to terms v${t.version}: ${body.note}`, topic: "TERMS", refId: t.id, createdAt: now() });
    return send(200, { success: true }), true;
  }
  const dm = path.match(/^\/partners\/sponsor\/deal\/deliverables\/([^/]+)$/);
  if (isSponsor && dm && req.method === "PATCH") {
    const d = store.deliverables.find((x) => x.id === dm[1]);
    if (!d) return send(404, { statusCode: 404, message: "Checklist item not found." }), true;
    if (d.owner !== "SPONSOR") return send(403, { statusCode: 403, message: "Only the organisers update this item." }), true;
    if (stale(d, body.version)) return send(409, { statusCode: 409, message: "This item was changed by someone else after you opened it. Reload to see the latest version." }), true;
    Object.assign(d, body.status ? { status: body.status } : {}, body.proofUrl !== undefined ? { proofUrl: body.proofUrl || null } : {}, { updatedAt: now() });
    return send(200, d), true;
  }
  const am = path.match(/^\/partners\/sponsor\/items\/(offer|giveaway)\/([^/]+)\/appeal$/);
  if (isSponsor && am && req.method === "POST") {
    const row = (am[1] === "offer" ? store.offers : store.giveaways).find((x) => x.id === am[2]);
    if (!row) return send(404, { statusCode: 404, message: "Not found." }), true;
    const reopened = row.status === "REJECTED";
    if (reopened) Object.assign(row, { status: "PENDING", updatedAt: now() });
    store.messages.push({ id: randomUUID(), sponsorId: store.profile.id, authorId: SPONSOR_USER_ID, authorName: "Riya Brand (Amrit Waters)", authorType: "SPONSOR", internal: false, body: `${reopened ? "Appeal" : "Change request"} on ${am[1]} "${row.title}": ${body.reason}`, topic: am[1].toUpperCase(), refId: row.id, createdAt: now() });
    store.log.push({ op: "appeal", kind: am[1], id: row.id, body });
    return send(200, { success: true, reopened, status: row.status }), true;
  }
  if (isSponsor && path === "/payments/sponsor/order" && req.method === "POST") {
    const p = store.payments.find((x) => x.id === body.paymentId);
    if (!p) return send(404, { statusCode: 404, message: "Payment request not found." }), true;
    if (p.status !== "REQUESTED") return send(400, { statusCode: 400, message: "This payment request was cancelled by the organisers." }), true;
    store.orders += 1;
    return send(200, { orderId: `order_sp_${store.orders}`, amountPaise: p.amountInr * 100, currency: "INR", keyId: "rzp_test_e2e", paymentId: p.id, reference: p.reference, title: p.title, prefill: { name: "Riya Brand", email: "brand@example.com", contact: "9876543217" } }), true;
  }

  // ---------- Sponsor deal (admin side) ----------
  if (isAdmin && path === "/admin/sponsors/deals") {
    const p = store.profile;
    const unread = store.messages.filter((m) => m.authorType === "SPONSOR" && (!store.staffReadAt || m.createdAt > store.staffReadAt)).length;
    return send(200, [{ id: p.id, brandName: p.brandName, industry: p.industry, tierInterest: p.tierInterest, status: p.status, contact: identity, stage: stage(), latestTerms: null, agreedTier: null, deliverables: store.deliverables.length, unread, lastMessageAt: store.messages.at(-1)?.createdAt ?? null, ...summary() }]), true;
  }
  if (isAdmin && path === "/admin/sponsors/payments") {
    return send(200, store.payments.map((x) => ({ ...paymentView(x), sponsor: { id: store.profile.id, brandName: store.profile.brandName, contact: identity } })).reverse()), true;
  }
  const ad = path.match(/^\/admin\/sponsors\/([^/]+)\/(deal|messages|terms|payments|deliverables)$/);
  if (isAdmin && ad) {
    if (ad[1] !== store.profile.id) return send(404, { statusCode: 404, message: "Sponsor not found." }), true;
    const p = store.profile;
    if (ad[2] === "deal") {
      store.staffReadAt = now();
      return send(200, { sponsor: { ...p, decisionNote: p.decisionNote ?? null, accountStatus: "ACTIVE", contact: identity }, offers: store.offers, giveaways: store.giveaways, ...deal(true) }), true;
    }
    if (ad[2] === "messages") {
      const m = { id: randomUUID(), sponsorId: p.id, authorId: user.id, authorName: "Admin (Rajgir Marathon)", authorType: "STAFF", internal: !!body.internal, body: body.body, topic: "GENERAL", refId: null, createdAt: now() };
      store.messages.push(m);
      store.log.push({ op: "staff-message", body });
      return send(201, m), true;
    }
    if (ad[2] === "terms") {
      if (p.status !== "approved" && p.status !== "discussion") return send(400, { statusCode: 400, message: "Approve the sponsor before sending terms." }), true;
      store.terms.forEach((t) => (t.status === "SENT" || t.status === "CHANGES_REQUESTED") && (t.status = "SUPERSEDED"));
      const t = { id: randomUUID(), sponsorId: p.id, version: store.terms.length + 1, tier: body.tier, amountInr: body.amountInr, inclusions: body.inclusions, paymentTerms: body.paymentTerms ?? null, status: "SENT", sentAt: now(), responseNote: null, respondedAt: null, updatedAt: now() };
      store.terms.push(t);
      sys(`Terms v${t.version} sent: ${t.tier}, ${inr(t.amountInr)}.`, "TERMS", t.id);
      store.log.push({ op: "send-terms", body });
      return send(201, t), true;
    }
    if (ad[2] === "payments") {
      if (p.status !== "approved") return send(400, { statusCode: 400, message: "Approve the sponsor before asking them to pay." }), true;
      const row = { id: randomUUID(), reference: `SP-${String(store.payments.length + 1).padStart(8, "0")}`, title: body.title, note: body.note ?? null, amountInr: body.amountInr, dueDate: body.dueDate ?? null, status: "REQUESTED", paidAt: null, providerPaymentId: null, method: null, cancelledReason: null, cancelledAt: null, createdAt: now(), updatedAt: now() };
      store.payments.push(row);
      sys(`Payment requested: ${row.title}, ${inr(row.amountInr)} (${row.reference}).`, "PAYMENT", row.id);
      store.log.push({ op: "release-payment", body });
      return send(201, paymentView(row)), true;
    }
    if (ad[2] === "deliverables") {
      const d = { id: randomUUID(), sponsorId: p.id, title: body.title, details: body.details || null, owner: body.owner ?? "ORGANISER", dueDate: body.dueDate || null, status: body.status ?? "TODO", proofUrl: body.proofUrl || null, termsVersion: null, sortOrder: store.deliverables.length + 1, updatedAt: now() };
      store.deliverables.push(d);
      return send(201, d), true;
    }
  }
  const pm = path.match(/^\/admin\/sponsors\/payments\/([^/]+)(\/cancel)?$/);
  if (isAdmin && pm) {
    const row = store.payments.find((x) => x.id === pm[1]);
    if (!row) return send(404, { statusCode: 404, message: "Payment request not found." }), true;
    if (row.status !== "REQUESTED") return send(400, { statusCode: 400, message: row.status === "PAID" ? "A paid request cannot be changed." : "A cancelled request cannot be changed." }), true;
    if (stale(row, body.version)) return send(409, { statusCode: 409, message: "This payment request was changed by someone else after you opened it. Reload to see the latest version." }), true;
    if (pm[2]) Object.assign(row, { status: "CANCELLED", cancelledReason: body.reason, cancelledAt: now(), updatedAt: now() });
    else Object.assign(row, body.title ? { title: body.title } : {}, body.amountInr ? { amountInr: body.amountInr } : {}, body.dueDate !== undefined ? { dueDate: body.dueDate || null } : {}, { updatedAt: now() });
    sys(pm[2] ? `Payment request ${row.reference} (${inr(row.amountInr)}) was cancelled: ${body.reason}` : `Payment request ${row.reference} updated: ${row.title}, ${inr(row.amountInr)}.`, "PAYMENT", row.id);
    store.log.push({ op: pm[2] ? "cancel-payment" : "update-payment", id: row.id, body });
    return send(200, paymentView(row)), true;
  }
  const delm = path.match(/^\/admin\/sponsors\/deliverables\/([^/]+)$/);
  if (isAdmin && delm) {
    const d = store.deliverables.find((x) => x.id === delm[1]);
    if (!d) return send(404, { statusCode: 404, message: "Checklist item not found." }), true;
    if (req.method === "DELETE") {
      store.deliverables.splice(store.deliverables.indexOf(d), 1);
      return send(200, { success: true }), true;
    }
    if (stale(d, body.version)) return send(409, { statusCode: 409, message: "This item was changed by someone else after you opened it. Reload to see the latest version." }), true;
    const { version: _v, ...changes } = body;
    Object.assign(d, changes, { updatedAt: now() });
    return send(200, d), true;
  }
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
      if (body.version && body.version !== row.updatedAt) {
        return send(409, { statusCode: 409, message: `This ${r[1] === "offers" ? "offer" : "giveaway"} was changed by the sponsor or another admin after you opened it. Reload to see the latest version.` }), true;
      }
      Object.assign(row, { updatedAt: now() });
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
