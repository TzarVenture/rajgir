import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { IDENTITY_SELECT } from '../users/users.service';
import { gstShareOfInclusive } from '../../common/constants/payments';
import {
  FOOD_PRODUCT_KINDS,
  MAX_VENDOR_PRODUCTS,
  PRODUCT_LIST_STATUS,
  PRODUCT_STATUS,
  STALL_HOLD_KIND,
  STALL_ORDER_STATUS,
  STALL_PAY_HOLD_HOURS,
  STALL_REVIEW_HOLD_HOURS,
  categoryAllowed,
  isFoodVendor,
} from '../../common/constants/vendors';
import {
  ReviewVendorProductsDto,
  StaffVendorMessageDto,
  SubmitVendorProductsDto,
  UpdateVendorProductDto,
  VendorProductDto,
} from './dto/vendor-ops.dto';

type Db = Prisma.TransactionClient | PrismaService;
export type VendorStaffActor = { id: string; email: string; role: string };

export const VENDOR_HREF = {
  products: '/dashboard/vendor/products',
  messages: '/dashboard/vendor/messages',
  stalls: '/dashboard/vendor/stalls',
};
export const ADMIN_VENDOR_HREF = (vendorId: string) => `/admin/vendors/${vendorId}`;

const STALE = 'This product list was changed after you opened it. Reload to see the latest version.';
const HOUR = 3_600_000;
/** The next version stamp of a product list: always later than the last one, even within the same millisecond. */
const nextVersion = (prev: Date, now: Date) => new Date(Math.max(now.getTime(), prev.getTime() + 1));
/** Lists the vendor may send for review (an approved list is edited first, which moves it back to DRAFT). */
const SUBMITTABLE: string[] = [PRODUCT_LIST_STATUS.DRAFT, PRODUCT_LIST_STATUS.CHANGES_REQUESTED, PRODUCT_LIST_STATUS.REJECTED, PRODUCT_LIST_STATUS.SUBMITTED];
/** Lists the organisers may decide on (a DRAFT is still being written by the vendor). */
const REVIEWABLE: string[] = [PRODUCT_LIST_STATUS.SUBMITTED, PRODUCT_LIST_STATUS.APPROVED, PRODUCT_LIST_STATUS.CHANGES_REQUESTED, PRODUCT_LIST_STATUS.REJECTED];

/** Unread vendor messages per vendor for the admin list (best effort: the list still loads without it). */
export async function unreadVendorMessages(prisma: PrismaService): Promise<Map<string, number>> {
  try {
    const rows = await prisma.$queryRaw<Array<{ vendor_id: string; n: number }>>`
      SELECT m.vendor_id, count(*)::int AS n
      FROM vendor_messages m JOIN vendor_profiles v ON v.id = m.vendor_id
      WHERE m.author_role = 'VENDOR' AND (v.staff_last_read_at IS NULL OR m.created_at > v.staff_last_read_at)
      GROUP BY m.vendor_id`;
    return new Map((Array.isArray(rows) ? rows : []).map((r) => [r.vendor_id, Number(r.n)]));
  } catch {
    return new Map();
  }
}

/** A SYSTEM line in the vendor's thread. Best effort: the change it describes has already been saved. */
export async function logVendorEvent(db: Db, vendorId: string, body: string, internal = false) {
  try {
    await db.vendorMessage.create({ data: { vendorId, authorRole: 'SYSTEM', body: body.slice(0, 2000), internal } });
  } catch {
    /* the thread line is a record, not the change itself */
  }
}


/**
 * Vendor product lists, their review by the organisers, stall reservations while a list is reviewed, and the
 * vendor <-> expo desk conversation. A vendor can pay for a stall only once their list is APPROVED (enforced in
 * PaymentsService.createVendorStallOrder). Each change is written to the thread, audited (staff actions) and
 * notified to the other side, so both portals always show the same state.
 */
@Injectable()
export class VendorOpsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  // ------------------------------------------------------------------ helpers

  private async vendorOf(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true, status: true, firstName: true, lastName: true } });
    const vendor = await this.prisma.vendorProfile.findUnique({ where: { userId } });
    if (!user || user.role !== Role.VENDOR || !vendor) throw new ForbiddenException('Only vendor accounts can use the expo vendor portal.');
    return { user, vendor };
  }

  private async lockVendor(tx: Db, vendorId: string) {
    await tx.$queryRaw`SELECT id FROM vendor_profiles WHERE id = ${vendorId}::uuid FOR UPDATE`;
  }

  private checkPrices(p: { priceMin?: number | null; priceMax?: number | null }) {
    if (p.priceMin != null && p.priceMax != null && p.priceMax < p.priceMin) {
      throw new BadRequestException('The highest price cannot be lower than the lowest price.');
    }
  }

  /**
   * Any change to the list: the item goes back to PENDING, the version moves on, and a decided list (approved, changes
   * asked, rejected) goes back to DRAFT so the vendor sends it again. A list under review stays SUBMITTED (the
   * organisers' review is refused if it was made against an older version).
   */
  private async touchList(tx: Db, vendor: { id: string; productsStatus: string; productsUpdatedAt: Date }, now: Date) {
    const next = vendor.productsStatus === PRODUCT_LIST_STATUS.SUBMITTED ? PRODUCT_LIST_STATUS.SUBMITTED : PRODUCT_LIST_STATUS.DRAFT;
    await tx.vendorProfile.update({ where: { id: vendor.id }, data: { productsStatus: next, productsUpdatedAt: nextVersion(vendor.productsUpdatedAt, now) } });
    return next;
  }

  private async audit(actor: VendorStaffActor, action: string, summary: string, vendorId: string) {
    await this.prisma.auditLog.create({
      data: { actorEmail: actor.email, actorRole: actor.role, action, targetType: 'VENDOR', targetId: vendorId, summary: summary.slice(0, 400) },
    });
  }

  /** The stall this vendor is holding right now (reservation or checkout), if any. */
  private async heldStall(db: Db, vendorId: string, now: Date) {
    return db.expoStall.findFirst({ where: { heldByVendorId: vendorId, vendorId: null, heldUntil: { gt: now } } });
  }

  private async unreadForVendor(vendor: { id: string; vendorLastReadAt: Date | null }) {
    return this.prisma.vendorMessage.count({
      where: { vendorId: vendor.id, internal: false, authorRole: { not: 'VENDOR' }, ...(vendor.vendorLastReadAt ? { createdAt: { gt: vendor.vendorLastReadAt } } : {}) },
    });
  }

  // ------------------------------------------------------------------ vendor: products

  async myProducts(userId: string) {
    const { vendor } = await this.vendorOf(userId);
    const now = new Date();
    const [products, held, expoStall, unreadMessages] = await Promise.all([
      this.prisma.vendorProduct.findMany({ where: { vendorId: vendor.id }, orderBy: { createdAt: 'asc' } }),
      this.heldStall(this.prisma, vendor.id, now),
      this.prisma.expoStall.findUnique({ where: { vendorId: vendor.id } }),
      this.unreadForVendor(vendor),
    ]);
    const food = isFoodVendor(vendor.stallCategory, vendor.stallSize);
    return {
      vendorStatus: vendor.status,
      status: vendor.productsStatus,
      submittedAt: vendor.productsSubmittedAt,
      reviewedAt: vendor.productsReviewedAt,
      reviewNote: vendor.productsReviewNote,
      version: vendor.productsUpdatedAt.toISOString(),
      canPay: vendor.productsStatus === PRODUCT_LIST_STATUS.APPROVED && vendor.status !== 'pending' && vendor.status !== 'rejected',
      needsFssai: (food || products.some((p) => FOOD_PRODUCT_KINDS.includes(p.kind))) && !vendor.fssaiNumber,
      maxProducts: MAX_VENDOR_PRODUCTS,
      products,
      heldStall: held ? { id: held.id, stallNumber: held.stallNumber, expoZone: held.expoZone, fee: held.fee, powerFee: held.powerFee, holdKind: held.holdKind, heldUntil: held.heldUntil } : null,
      allocatedStall: expoStall ? { id: expoStall.id, stallNumber: expoStall.stallNumber, expoZone: expoStall.expoZone } : null,
      unreadMessages,
    };
  }

  async createProduct(userId: string, dto: VendorProductDto) {
    const { vendor } = await this.vendorOf(userId);
    if (vendor.status === 'rejected') throw new BadRequestException('Your vendor application was not approved, so you cannot list products.');
    this.checkPrices(dto);
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await this.lockVendor(tx, vendor.id);
      const fresh = await tx.vendorProfile.findUnique({ where: { id: vendor.id } });
      const count = await tx.vendorProduct.count({ where: { vendorId: vendor.id } });
      if (count >= MAX_VENDOR_PRODUCTS) throw new BadRequestException(`You can list up to ${MAX_VENDOR_PRODUCTS} products. Group similar items together.`);
      const product = await tx.vendorProduct.create({
        data: { vendorId: vendor.id, name: dto.name, description: dto.description, kind: dto.kind, priceMin: dto.priceMin ?? null, priceMax: dto.priceMax ?? null, status: PRODUCT_STATUS.PENDING },
      });
      const status = await this.touchList(tx, fresh!, now);
      return { product, status };
    });
  }

  async updateProduct(userId: string, productId: string, dto: UpdateVendorProductDto) {
    const { vendor } = await this.vendorOf(userId);
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await this.lockVendor(tx, vendor.id);
      const product = await tx.vendorProduct.findUnique({ where: { id: productId } });
      if (!product || product.vendorId !== vendor.id) throw new NotFoundException('Product not found.');
      const next = {
        name: dto.name ?? product.name,
        description: dto.description ?? product.description,
        kind: dto.kind ?? product.kind,
        priceMin: dto.priceMin !== undefined ? dto.priceMin : product.priceMin,
        priceMax: dto.priceMax !== undefined ? dto.priceMax : product.priceMax,
      };
      this.checkPrices(next);
      const changed = (Object.keys(next) as Array<keyof typeof next>).some((k) => next[k] !== product[k]);
      if (!changed) return { product, status: vendor.productsStatus };
      const fresh = await tx.vendorProfile.findUnique({ where: { id: vendor.id } });
      const updated = await tx.vendorProduct.update({ where: { id: productId }, data: { ...next, status: PRODUCT_STATUS.PENDING, reviewNote: null } });
      const status = await this.touchList(tx, fresh!, now);
      return { product: updated, status };
    });
  }

  async deleteProduct(userId: string, productId: string) {
    const { vendor } = await this.vendorOf(userId);
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await this.lockVendor(tx, vendor.id);
      const product = await tx.vendorProduct.findUnique({ where: { id: productId } });
      if (!product || product.vendorId !== vendor.id) throw new NotFoundException('Product not found.');
      const fresh = await tx.vendorProfile.findUnique({ where: { id: vendor.id } });
      await tx.vendorProduct.delete({ where: { id: productId } });
      // Removing a rejected item from an approved list changes nothing the organisers approved.
      const status =
        fresh!.productsStatus === PRODUCT_LIST_STATUS.APPROVED && product.status === PRODUCT_STATUS.REJECTED
          ? (await tx.vendorProfile.update({ where: { id: vendor.id }, data: { productsUpdatedAt: nextVersion(fresh!.productsUpdatedAt, now) } }), PRODUCT_LIST_STATUS.APPROVED)
          : await this.touchList(tx, fresh!, now);
      return { deleted: true, status };
    });
  }

  /**
   * Sends the list to the organisers. With a stall, that stall is reserved for STALL_REVIEW_HOLD_HOURS so nobody else
   * can buy it while the list is reviewed (approved vendors only). Sending again while it is under review only
   * changes the reserved stall.
   */
  async submitProducts(userId: string, dto: SubmitVendorProductsDto) {
    const { user, vendor } = await this.vendorOf(userId);
    if (vendor.status === 'rejected') throw new BadRequestException('Your vendor application was not approved.');
    if (!SUBMITTABLE.includes(vendor.productsStatus)) {
      throw new BadRequestException('Your product list is already approved. Book and pay for a stall under Book a stall.');
    }
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      await this.lockVendor(tx, vendor.id);
      const fresh = (await tx.vendorProfile.findUnique({ where: { id: vendor.id } }))!;
      const products = await tx.vendorProduct.findMany({ where: { vendorId: vendor.id } });
      if (products.length === 0) throw new BadRequestException('Add at least one product before sending your list.');
      const wasSubmitted = fresh.productsStatus === PRODUCT_LIST_STATUS.SUBMITTED;

      let reserved: { stallNumber: string; expoZone: string; heldUntil: Date } | null = null;
      if (dto.stallId) {
        if (fresh.status === 'pending') {
          throw new BadRequestException('You can reserve a stall once your application is approved. Send your list without a stall for now.');
        }
        const own = await tx.expoStall.findUnique({ where: { vendorId: vendor.id } });
        if (own) throw new ConflictException(`You already have stall ${own.stallNumber}.`);
        const stall = await tx.expoStall.findUnique({ where: { id: dto.stallId } });
        if (!stall) throw new NotFoundException('Stall not found.');
        if (stall.status !== 'AVAILABLE' || stall.vendorId) throw new ConflictException(`Stall ${stall.stallNumber} is no longer available.`);
        if (!categoryAllowed(stall.allowedCategory, fresh.stallCategory)) {
          throw new BadRequestException(`Stall ${stall.stallNumber} is reserved for "${stall.allowedCategory}" vendors.`);
        }
        if (fresh.electricPowerRequired && stall.powerFee == null) {
          throw new BadRequestException(`Stall ${stall.stallNumber} has no power point. Pick a stall with power, or untick "Electricity needed" on your business profile.`);
        }
        const heldUntil = new Date(now.getTime() + STALL_REVIEW_HOLD_HOURS * HOUR);
        const held = await tx.expoStall.updateMany({
          where: { id: stall.id, status: 'AVAILABLE', vendorId: null, OR: [{ heldUntil: null }, { heldUntil: { lt: now } }, { heldByVendorId: vendor.id }] },
          data: { heldByVendorId: vendor.id, heldUntil, holdKind: STALL_HOLD_KIND.REVIEW },
        });
        if (held.count === 0) throw new ConflictException(`Another vendor is holding stall ${stall.stallNumber}. Pick another stall.`);
        await tx.expoStall.updateMany({
          where: { heldByVendorId: vendor.id, id: { not: stall.id }, vendorId: null },
          data: { heldByVendorId: null, heldUntil: null, holdKind: null },
        });
        reserved = { stallNumber: stall.stallNumber, expoZone: stall.expoZone, heldUntil };
      }

      if (wasSubmitted && !reserved) return { wasSubmitted, reserved, count: products.length };
      await tx.vendorProfile.update({
        where: { id: vendor.id },
        data: wasSubmitted
          ? { productsUpdatedAt: nextVersion(fresh.productsUpdatedAt, now) }
          : { productsStatus: PRODUCT_LIST_STATUS.SUBMITTED, productsSubmittedAt: now, productsUpdatedAt: nextVersion(fresh.productsUpdatedAt, now) },
      });
      if (!wasSubmitted) {
        await logVendorEvent(tx, vendor.id, `${fresh.businessName} sent ${products.length} product(s) for review${reserved ? ` and reserved stall ${reserved.stallNumber}` : ''}.`);
      } else if (reserved) {
        await logVendorEvent(tx, vendor.id, `${fresh.businessName} reserved stall ${reserved.stallNumber} while the list is reviewed.`);
      }
      return { wasSubmitted, reserved, count: products.length };
    });

    if (!result.wasSubmitted) {
      await this.notifications?.notifyAdmins({
        category: 'APPROVAL',
        title: `Products to review: ${vendor.businessName}`,
        message: `${user.firstName} ${user.lastName} sent ${result.count} product(s)${result.reserved ? ` and reserved stall ${result.reserved.stallNumber}` : ''}.`,
        href: ADMIN_VENDOR_HREF(vendor.id),
      });
    }
    return { status: PRODUCT_LIST_STATUS.SUBMITTED, reserved: result.reserved };
  }

  // ------------------------------------------------------------------ vendor: messages

  async myThread(userId: string) {
    const { vendor } = await this.vendorOf(userId);
    const messages = await this.prisma.vendorMessage.findMany({
      where: { vendorId: vendor.id, internal: false },
      orderBy: { createdAt: 'asc' },
      take: 500,
      select: { id: true, authorRole: true, authorName: true, body: true, createdAt: true },
    });
    // Read up to the newest line shown (never earlier than now).
    const last = messages.at(-1)?.createdAt;
    const readAt = last && last.getTime() > Date.now() ? last : new Date();
    await this.prisma.vendorProfile.update({ where: { id: vendor.id }, data: { vendorLastReadAt: readAt } });
    return { vendorId: vendor.id, businessName: vendor.businessName, messages };
  }

  async vendorPostMessage(userId: string, body: string) {
    const { user, vendor } = await this.vendorOf(userId);
    const message = await this.prisma.vendorMessage.create({
      data: { vendorId: vendor.id, authorId: userId, authorRole: 'VENDOR', authorName: `${user.firstName} ${user.lastName}`.trim().slice(0, 128), body },
      select: { id: true, authorRole: true, authorName: true, body: true, createdAt: true },
    });
    await this.prisma.vendorProfile.update({ where: { id: vendor.id }, data: { vendorLastReadAt: message.createdAt } });
    await this.notifications?.notifyAdmins({
      category: 'CHAT',
      title: `Message from ${vendor.businessName}`,
      message: body.slice(0, 160),
      href: ADMIN_VENDOR_HREF(vendor.id),
    });
    return message;
  }

  // ------------------------------------------------------------------ staff

  /** Everything about one vendor for the admin record page; opening it marks the vendor's messages read. */
  async adminVendor(vendorId: string) {
    const vendor = await this.prisma.vendorProfile.findUnique({
      where: { id: vendorId },
      include: {
        user: { select: { ...IDENTITY_SELECT, status: true } },
        expoStall: true,
        products: { orderBy: { createdAt: 'asc' } },
        messages: { orderBy: { createdAt: 'asc' }, take: 500 },
        stallOrders: { where: { status: { not: STALL_ORDER_STATUS.CREATED } }, orderBy: { createdAt: 'desc' } },
      },
    });
    if (!vendor) throw new NotFoundException('Vendor not found.');
    const now = new Date();
    const unreadBeforeOpen = vendor.messages.filter((m) => m.authorRole === 'VENDOR' && (!vendor.staffLastReadAt || m.createdAt > vendor.staffLastReadAt)).length;
    const held = await this.heldStall(this.prisma, vendor.id, now);
    await this.prisma.vendorProfile.update({ where: { id: vendor.id }, data: { staffLastReadAt: now } });
    const { fssaiDocKey, stallOrders, ...rest } = vendor;
    return {
      vendor: {
        ...rest,
        hasFssaiDocument: Boolean(fssaiDocKey),
        accountStatus: vendor.user.status,
        productsVersion: vendor.productsUpdatedAt.toISOString(),
      },
      heldStall: held,
      orders: stallOrders.map((o) => {
        const amount = Math.round(o.amountPaise / 100);
        return { ...o, amount, powerFee: Math.round(o.powerFeePaise / 100), gstAmount: gstShareOfInclusive(amount) };
      }),
      unreadBeforeOpen,
    };
  }

  /**
   * The organisers' decision on a product list. APPROVE: items not named are approved (unless already rejected), at
   * least one must be approved, and a stall the vendor reserved is kept STALL_PAY_HOLD_HOURS for payment. CHANGES:
   * the vendor edits and sends again (the reservation runs on). REJECT: every item is rejected and the reservation
   * is released. Refused if the vendor changed the list after the reviewer opened it.
   */
  async reviewProducts(vendorId: string, dto: ReviewVendorProductsDto, actor: VendorStaffActor) {
    const note = dto.note?.trim() || null;
    if (dto.decision !== 'APPROVE' && !note) throw new BadRequestException('Tell the vendor what to change.');
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      await this.lockVendor(tx, vendorId);
      const vendor = await tx.vendorProfile.findUnique({ where: { id: vendorId }, include: { products: true, expoStall: { select: { id: true } } } });
      if (!vendor) throw new NotFoundException('Vendor not found.');
      if (dto.version && vendor.productsUpdatedAt.toISOString() !== dto.version) throw new ConflictException(STALE);
      if (!REVIEWABLE.includes(vendor.productsStatus)) throw new BadRequestException('The vendor has not sent their product list yet.');
      if (vendor.products.length === 0) throw new BadRequestException('This vendor has no products to review.');

      const decisions = new Map((dto.items ?? []).map((i) => [i.id, i]));
      for (const id of decisions.keys()) {
        if (!vendor.products.some((p) => p.id === id)) throw new BadRequestException('One of the products is no longer on the list. Reload and review again.');
      }
      const outcome = vendor.products.map((p) => {
        const d = decisions.get(p.id);
        const status = d?.status ?? (dto.decision === 'REJECT' ? PRODUCT_STATUS.REJECTED : dto.decision === 'APPROVE' ? (p.status === PRODUCT_STATUS.REJECTED ? PRODUCT_STATUS.REJECTED : PRODUCT_STATUS.APPROVED) : p.status);
        const reviewNote = d ? d.note?.trim() || null : p.reviewNote;
        return { p, status: dto.decision === 'REJECT' ? PRODUCT_STATUS.REJECTED : status, reviewNote };
      });
      const approved = outcome.filter((o) => o.status === PRODUCT_STATUS.APPROVED).length;
      if (dto.decision === 'APPROVE' && approved === 0) throw new BadRequestException('Approve at least one product, or reject the list.');

      for (const o of outcome) {
        if (o.status !== o.p.status || o.reviewNote !== o.p.reviewNote) {
          await tx.vendorProduct.update({ where: { id: o.p.id }, data: { status: o.status, reviewNote: o.reviewNote } });
        }
      }
      const listStatus =
        dto.decision === 'APPROVE' ? PRODUCT_LIST_STATUS.APPROVED : dto.decision === 'CHANGES' ? PRODUCT_LIST_STATUS.CHANGES_REQUESTED : PRODUCT_LIST_STATUS.REJECTED;
      await tx.vendorProfile.update({
        where: { id: vendorId },
        data: { productsStatus: listStatus, productsReviewedAt: now, productsReviewedBy: actor.email, productsReviewNote: note, productsUpdatedAt: nextVersion(vendor.productsUpdatedAt, now) },
      });

      // The reserved stall: kept for payment, left running, or released.
      const held = await this.heldStall(tx, vendorId, now);
      let holdNote = '';
      if (held && !vendor.expoStall) {
        if (dto.decision === 'APPROVE') {
          const until = new Date(Math.max(held.heldUntil!.getTime(), now.getTime() + STALL_PAY_HOLD_HOURS * HOUR));
          await tx.expoStall.updateMany({ where: { id: held.id, heldByVendorId: vendorId }, data: { holdKind: STALL_HOLD_KIND.PAY, heldUntil: until } });
          holdNote = ` Stall ${held.stallNumber} is kept for you until ${until.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}: pay to book it.`;
        } else if (dto.decision === 'REJECT') {
          await tx.expoStall.updateMany({ where: { id: held.id, heldByVendorId: vendorId }, data: { heldByVendorId: null, heldUntil: null, holdKind: null } });
          holdNote = ` Stall ${held.stallNumber} is no longer reserved.`;
        }
      }

      const rejectedItems = outcome.filter((o) => o.status === PRODUCT_STATUS.REJECTED).map((o) => o.p.name);
      const line =
        dto.decision === 'APPROVE'
          ? `Product list approved (${approved} item(s))${rejectedItems.length ? `; not allowed: ${rejectedItems.join(', ')}` : ''}.${note ? ` Note: ${note}` : ''}${holdNote}`
          : dto.decision === 'CHANGES'
            ? `Changes requested to the product list: ${note}`
            : `Product list rejected: ${note}${holdNote}`;
      await logVendorEvent(tx, vendorId, line);
      return { vendor, listStatus, approved, rejectedItems, holdNote, line };
    });

    await this.audit(actor, `VENDOR_PRODUCTS_${dto.decision}`, `${result.vendor.businessName}: ${result.line}`, vendorId);
    await this.notifications?.notifyUser({
      userId: result.vendor.userId,
      category: 'APPROVAL',
      title:
        dto.decision === 'APPROVE' ? 'Product list approved: you can book your stall' : dto.decision === 'CHANGES' ? 'Changes needed to your product list' : 'Product list not approved',
      message: (dto.decision === 'APPROVE' ? `${result.approved} product(s) approved.${result.holdNote}` : note ?? '').slice(0, 300),
      href: dto.decision === 'APPROVE' ? VENDOR_HREF.stalls : VENDOR_HREF.products,
    });
    return { status: result.listStatus, approved: result.approved, rejected: result.rejectedItems.length };
  }

  async staffPostMessage(vendorId: string, dto: StaffVendorMessageDto, actor: VendorStaffActor) {
    const vendor = await this.prisma.vendorProfile.findUnique({ where: { id: vendorId }, select: { id: true, userId: true, businessName: true } });
    if (!vendor) throw new NotFoundException('Vendor not found.');
    const internal = Boolean(dto.internal);
    const message = await this.prisma.vendorMessage.create({
      data: { vendorId, authorId: actor.id, authorRole: 'STAFF', authorName: 'Expo desk', body: dto.body, internal },
    });
    await this.prisma.vendorProfile.update({ where: { id: vendorId }, data: { staffLastReadAt: message.createdAt } });
    await this.audit(actor, internal ? 'VENDOR_NOTE' : 'VENDOR_MESSAGE', `${vendor.businessName}: ${internal ? 'staff note' : 'message'} — ${dto.body}`, vendorId);
    if (!internal) {
      await this.notifications?.notifyUser({
        userId: vendor.userId,
        category: 'CHAT',
        title: 'New message from the expo desk',
        message: dto.body.slice(0, 160),
        href: VENDOR_HREF.messages,
      });
    }
    return message;
  }
}
