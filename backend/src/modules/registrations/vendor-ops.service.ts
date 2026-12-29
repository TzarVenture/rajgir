import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit, Optional, ServiceUnavailableException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { ChatGateway } from '../chat/chat.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService } from '../storage/storage.service';
import { IDENTITY_SELECT } from '../users/users.service';
import { gstShareOfInclusive } from '../../common/constants/payments';
import {
  ACTIVE_INTEREST_STATUSES,
  DEFAULT_MAX_STALL_LIMIT,
  DOC_REQUEST_STATUS,
  FOOD_PRODUCT_KINDS,
  LOCKING_PRODUCT_INTEREST_STATUSES,
  MAX_VENDOR_PRODUCTS,
  PRODUCT_LIST_STATUS,
  PRODUCT_STATUS,
  STALL_APPEAL_STATUS,
  STALL_HOLD_KIND,
  STALL_INTEREST_STATUS,
  STALL_ORDER_STATUS,
  STALL_PAY_HOLD_HOURS,
  STALL_REVIEW_HOLD_HOURS,
  categoryAllowed,
  isFoodVendor,
} from '../../common/constants/vendors';
import { detectDocument, stallMirror, CLEARED_STALL_MIRROR } from './vendor-stalls.util';
import {
  CancelStallBookingDto,
  CreateStallAppealDto,
  CreateStallInterestDto,
  MoveVendorStallDto,
  RequestVendorDocumentDto,
  ReviewStallAppealDto,
  ReviewStallInterestDto,
  ReviewVendorDocumentDto,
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
export class VendorOpsService implements OnModuleInit, OnModuleDestroy {
  private expiryTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly chatGateway?: ChatGateway,
  ) {}

  onModuleInit() {
    // Background sweep every 5 minutes: expire overdue 12h windows and send 4-hour reminders.
    this.expiryTimer = setInterval(() => {
      void this.expireStaleInterests().catch(() => {});
      void this.sendPaymentReminders().catch(() => {});
    }, 5 * 60_000);
    if (this.expiryTimer.unref) this.expiryTimer.unref();
  }

  onModuleDestroy() {
    if (this.expiryTimer) clearInterval(this.expiryTimer);
    this.expiryTimer = null;
  }

  private async emitVendorLive(vendorId: string, userId?: string) {
    try {
      if (userId) this.chatGateway?.notifyUser(userId, 'vendor:update', { vendorId });
      const admins = await this.prisma.user.findMany({ where: { role: Role.SUPER_ADMIN }, select: { id: true } });
      for (const a of admins) this.chatGateway?.notifyUser(a.id, 'vendor:update', { vendorId });
    } catch {
      /* live socket emit is best-effort */
    }
  }

  /** Sends one deduped reminder when an approved stall interest has 4 hours or less left to pay. */
  async sendPaymentReminders(): Promise<number> {
    const now = new Date();
    const soon = new Date(now.getTime() + 4 * HOUR);
    const due = await this.prisma.expoStallInterest.findMany({
      where: { status: STALL_INTEREST_STATUS.APPROVED, paymentExpiresAt: { gt: now, lte: soon } },
      include: { stall: { select: { id: true, stallNumber: true } }, vendor: { select: { id: true, userId: true, businessName: true } } },
    });
    let sent = 0;
    for (const item of due) {
      const marker = `Reminder: less than 4 hours left to pay for stall ${item.stall.stallNumber}`;
      const exists = await this.prisma.vendorMessage.findFirst({
        where: { vendorId: item.vendorId, authorRole: 'SYSTEM', body: { startsWith: marker } },
        select: { id: true },
      });
      if (exists) continue;
      await logVendorEvent(
        this.prisma,
        item.vendorId,
        `${marker} (due ${item.paymentExpiresAt!.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}).`,
      );
      await this.notifications?.notifyUser({
        userId: item.vendor.userId,
        category: 'PAYMENT',
        title: `4 hours left to pay for Stall ${item.stall.stallNumber}`,
        message: `Complete your payment soon or Stall ${item.stall.stallNumber} will reopen for other vendors.`,
        href: VENDOR_HREF.stalls,
      });
      void this.emitVendorLive(item.vendorId, item.vendor.userId);
      sent += 1;
    }
    return sent;
  }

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

  /** Lazily expires any APPROVED stall interest whose 12-hour payment window has passed. */
  async expireStaleInterests(): Promise<number> {
    const now = new Date();
    const stale = await this.prisma.expoStallInterest.findMany({
      where: { status: STALL_INTEREST_STATUS.APPROVED, paymentExpiresAt: { lt: now } },
      include: { stall: { select: { id: true, stallNumber: true } }, vendor: { select: { id: true, userId: true, businessName: true } } },
    });
    if (stale.length === 0) return 0;

    let expiredCount = 0;
    for (const item of stale) {
      const moved = await this.prisma.$transaction(async (tx) => {
        const upd = await tx.expoStallInterest.updateMany({
          where: { id: item.id, status: STALL_INTEREST_STATUS.APPROVED },
          data: { status: STALL_INTEREST_STATUS.EXPIRED, decidedAt: now },
        });
        if (upd.count === 0) return false;
        await tx.expoStall.updateMany({
          where: { id: item.stallId, heldByVendorId: item.vendorId, vendorId: null },
          data: { heldByVendorId: null, heldUntil: null, holdKind: null },
        });
        await logVendorEvent(
          tx,
          item.vendorId,
          `Your 12-hour payment window for stall ${item.stall.stallNumber} expired. The stall is open again for other vendors.`,
        );
        return true;
      });
      if (!moved) continue;
      expiredCount += 1;
      await this.notifications?.notifyUser({
        userId: item.vendor.userId,
        category: 'APPROVAL',
        title: `Payment window expired for stall ${item.stall.stallNumber}`,
        message: `You did not complete payment within 12 hours, so stall ${item.stall.stallNumber} has been reopened.`,
        href: VENDOR_HREF.stalls,
      });
      await this.notifications?.notifyAdmins({
        category: 'APPROVAL',
        title: `Stall approval expired: ${item.stall.stallNumber}`,
        message: `${item.vendor.businessName} missed the 12-hour payment window for stall ${item.stall.stallNumber}. It is open for selection again.`,
        href: '/admin/vendors',
      });
    }
    return expiredCount;
  }

  /** Maps productId -> list of stall numbers where the product is locked by an active or confirmed interest. */
  private async lockedProductMap(db: Db, vendorId: string): Promise<Map<string, string[]>> {
    const interests = await db.expoStallInterest.findMany({
      where: { vendorId, status: { in: LOCKING_PRODUCT_INTEREST_STATUSES as string[] } },
      select: { productIds: true, stall: { select: { stallNumber: true } } },
    });
    const map = new Map<string, string[]>();
    for (const row of interests) {
      for (const pid of row.productIds) {
        const list = map.get(pid) ?? [];
        if (!list.includes(row.stall.stallNumber)) list.push(row.stall.stallNumber);
        map.set(pid, list);
      }
    }
    return map;
  }

  private async unreadForVendor(vendor: { id: string; vendorLastReadAt: Date | null }) {
    return this.prisma.vendorMessage.count({
      where: { vendorId: vendor.id, internal: false, authorRole: { not: 'VENDOR' }, ...(vendor.vendorLastReadAt ? { createdAt: { gt: vendor.vendorLastReadAt } } : {}) },
    });
  }

  // ------------------------------------------------------------------ vendor: products

  async myProducts(userId: string) {
    const { vendor } = await this.vendorOf(userId);
    await this.expireStaleInterests();
    const now = new Date();
    const [products, held, expoStalls, unreadMessages, lockedMap] = await Promise.all([
      this.prisma.vendorProduct.findMany({ where: { vendorId: vendor.id }, orderBy: { createdAt: 'asc' } }),
      this.heldStall(this.prisma, vendor.id, now),
      this.prisma.expoStall.findMany({ where: { vendorId: vendor.id }, orderBy: { stallNumber: 'asc' } }),
      this.unreadForVendor(vendor),
      this.lockedProductMap(this.prisma, vendor.id),
    ]);
    const food = isFoodVendor(vendor.stallCategory, vendor.stallSize);
    const firstStall = expoStalls[0] ?? null;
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
      products: products.map((p) => ({
        ...p,
        lockedStallNumbers: lockedMap.get(p.id) ?? [],
        isLocked: (lockedMap.get(p.id)?.length ?? 0) > 0,
      })),
      heldStall: held ? { id: held.id, stallNumber: held.stallNumber, expoZone: held.expoZone, fee: held.fee, powerFee: held.powerFee, holdKind: held.holdKind, heldUntil: held.heldUntil } : null,
      allocatedStall: firstStall ? { id: firstStall.id, stallNumber: firstStall.stallNumber, expoZone: firstStall.expoZone } : null,
      allocatedStalls: expoStalls.map((s) => ({ id: s.id, stallNumber: s.stallNumber, expoZone: s.expoZone })),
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
      const lockedMap = await this.lockedProductMap(tx, vendor.id);
      const lockedStalls = lockedMap.get(productId) ?? [];
      if (lockedStalls.length > 0) {
        throw new ConflictException(`This product is attached to stall ${lockedStalls.join(', ')} and cannot be edited. Message the expo desk if you need a change.`);
      }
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
      const lockedMap = await this.lockedProductMap(tx, vendor.id);
      const lockedStalls = lockedMap.get(productId) ?? [];
      if (lockedStalls.length > 0) {
        throw new ConflictException(`This product is attached to stall ${lockedStalls.join(', ')} and cannot be deleted.`);
      }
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
        const own = await tx.expoStall.findFirst({ where: { vendorId: vendor.id } });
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
    void this.emitVendorLive(vendor.id, userId);
    return message;
  }

  // ------------------------------------------------------------------ staff

  /** Everything about one vendor for the admin record page; opening it marks the vendor's messages read. */
  async adminVendor(vendorId: string) {
    await this.expireStaleInterests();
    const vendor = await this.prisma.vendorProfile.findUnique({
      where: { id: vendorId },
      include: {
        user: { select: { ...IDENTITY_SELECT, status: true } },
        expoStalls: {
          orderBy: { stallNumber: 'asc' },
          include: { raceCategory: { select: { id: true, distance: true, title: true } } },
        },
        products: { orderBy: { createdAt: 'asc' } },
        messages: { orderBy: { createdAt: 'asc' }, take: 500 },
        stallOrders: { where: { status: { not: STALL_ORDER_STATUS.CREATED } }, orderBy: { createdAt: 'desc' } },
        stallInterests: {
          orderBy: { createdAt: 'desc' },
          include: { stall: { select: { id: true, stallNumber: true, expoZone: true, stallSize: true, fee: true, powerFee: true, gstNote: true, status: true, raceCategory: { select: { id: true, distance: true, title: true } } } } },
        },
        stallAppeals: { orderBy: { createdAt: 'desc' } },
        documentRequests: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!vendor) throw new NotFoundException('Vendor not found.');
    const now = new Date();
    const unreadBeforeOpen = vendor.messages.filter((m) => m.authorRole === 'VENDOR' && (!vendor.staffLastReadAt || m.createdAt > vendor.staffLastReadAt)).length;
    const held = await this.heldStall(this.prisma, vendor.id, now);
    const lockedMap = await this.lockedProductMap(this.prisma, vendor.id);
    await this.prisma.vendorProfile.update({ where: { id: vendor.id }, data: { staffLastReadAt: now } });
    const { fssaiDocKey, stallOrders, expoStalls, products, ...rest } = vendor;
    return {
      vendor: {
        ...rest,
        expoStall: expoStalls[0] ?? null,
        expoStalls,
        products: products.map((p) => ({
          ...p,
          lockedStallNumbers: lockedMap.get(p.id) ?? [],
          isLocked: (lockedMap.get(p.id)?.length ?? 0) > 0,
        })),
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
      const vendor = await tx.vendorProfile.findUnique({ where: { id: vendorId }, include: { products: true, expoStalls: { select: { id: true } } } });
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
      if (held && vendor.expoStalls.length === 0) {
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
      void this.emitVendorLive(vendorId, vendor.userId);
    }
    return message;
  }

  // ------------------------------------------------------------------ stall interests (vendor)

  async myInterests(userId: string) {
    const { vendor } = await this.vendorOf(userId);
    await this.expireStaleInterests();
    const [interests, appeals, documentRequests, ownedStalls] = await Promise.all([
      this.prisma.expoStallInterest.findMany({
        where: { vendorId: vendor.id },
        orderBy: { createdAt: 'desc' },
        include: {
          stall: {
            select: {
              id: true,
              stallNumber: true,
              expoZone: true,
              stallSize: true,
              fee: true,
              powerFee: true,
              gstNote: true,
              moveInSlot: true,
              status: true,
              vendorId: true,
              raceCategory: { select: { id: true, distance: true, title: true } },
            },
          },
        },
      }),
      this.prisma.vendorStallAppeal.findMany({ where: { vendorId: vendor.id }, orderBy: { createdAt: 'desc' } }),
      this.prisma.vendorDocumentRequest.findMany({
        where: { vendorId: vendor.id },
        orderBy: { createdAt: 'desc' },
        select: { id: true, title: true, description: true, status: true, docType: true, docFilename: true, uploadedAt: true, adminNote: true, verifiedAt: true, createdAt: true },
      }),
      this.prisma.expoStall.count({ where: { vendorId: vendor.id } }),
    ]);
    const activeInterestCount = interests.filter((i) => ACTIVE_INTEREST_STATUSES.includes(i.status)).length;
    const maxStallLimit = vendor.maxStallLimit ?? DEFAULT_MAX_STALL_LIMIT;
    return {
      vendorStatus: vendor.status,
      maxStallLimit,
      usedSlots: activeInterestCount + ownedStalls,
      activeInterestCount,
      ownedStalls,
      interests: interests.map((i) => ({
        ...i,
        totalFee: i.stall.fee + (vendor.electricPowerRequired ? i.stall.powerFee ?? 0 : 0),
        gstAmount: gstShareOfInclusive(i.stall.fee + (vendor.electricPowerRequired ? i.stall.powerFee ?? 0 : 0)),
      })),
      appeals,
      documentRequests,
    };
  }

  async expressInterest(userId: string, stallId: string, dto: CreateStallInterestDto) {
    const { user, vendor } = await this.vendorOf(userId);
    await this.expireStaleInterests();
    if (vendor.status === 'pending') {
      throw new BadRequestException('Your vendor profile must be approved by the organisers before you can express interest in a stall.');
    }
    if (vendor.status === 'rejected' || user.status === 'SUSPENDED') {
      throw new BadRequestException('Your vendor account cannot apply for stalls right now.');
    }
    const uniqueProductIds = Array.from(new Set(dto.productIds ?? []));
    if (uniqueProductIds.length === 0) {
      throw new BadRequestException('Select at least one product from your catalog that you plan to sell at this stall.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await this.lockVendor(tx, vendor.id);
      const fresh = (await tx.vendorProfile.findUnique({ where: { id: vendor.id } }))!;
      const stall = await tx.expoStall.findUnique({
        where: { id: stallId },
        include: { raceCategory: { select: { title: true, distance: true } } },
      });
      if (!stall) throw new NotFoundException('Stall not found.');
      if (stall.status !== 'AVAILABLE' || stall.vendorId) {
        throw new ConflictException(`Stall ${stall.stallNumber} is no longer available.`);
      }
      if (!categoryAllowed(stall.allowedCategory, fresh.stallCategory)) {
        throw new BadRequestException(`Stall ${stall.stallNumber} is reserved for "${stall.allowedCategory}" vendors.`);
      }
      if (fresh.electricPowerRequired && stall.powerFee == null) {
        throw new BadRequestException(`Stall ${stall.stallNumber} has no power point. Pick a stall with power, or update your business profile.`);
      }

      const duplicate = await tx.expoStallInterest.findFirst({
        where: { stallId, vendorId: vendor.id, status: { in: ACTIVE_INTEREST_STATUSES as string[] } },
      });
      if (duplicate) throw new ConflictException(`You already have an active interest request for stall ${stall.stallNumber}.`);

      const [activeInterests, ownedStalls] = await Promise.all([
        tx.expoStallInterest.count({ where: { vendorId: vendor.id, status: { in: ACTIVE_INTEREST_STATUSES as string[] } } }),
        tx.expoStall.count({ where: { vendorId: vendor.id } }),
      ]);
      const maxLimit = fresh.maxStallLimit ?? DEFAULT_MAX_STALL_LIMIT;
      if (activeInterests + ownedStalls >= maxLimit) {
        throw new BadRequestException(
          `You have reached your limit of ${maxLimit} stall(s). Withdraw an interest or submit an appeal to request more stalls.`,
        );
      }

      const products = await tx.vendorProduct.findMany({
        where: { vendorId: vendor.id, id: { in: uniqueProductIds } },
      });
      if (products.length !== uniqueProductIds.length) {
        throw new BadRequestException('One or more selected products were not found in your catalog.');
      }

      const snapshot = products.map((p) => ({
        id: p.id,
        name: p.name,
        kind: p.kind,
        priceMin: p.priceMin,
        priceMax: p.priceMax,
      }));
      const interest = await tx.expoStallInterest.create({
        data: {
          stallId,
          vendorId: vendor.id,
          status: STALL_INTEREST_STATUS.PENDING,
          productIds: products.map((p) => p.id),
          productSnapshot: snapshot,
          vendorNote: dto.note?.trim() || null,
        },
      });
      await logVendorEvent(
        tx,
        vendor.id,
        `${fresh.businessName} expressed interest in stall ${stall.stallNumber} (${products.length} product(s) selected).`,
      );
      return { interest, stall, count: products.length };
    });

    await this.notifications?.notifyAdmins({
      category: 'APPROVAL',
      title: `New stall interest: Stall ${result.stall.stallNumber}`,
      message: `${vendor.businessName} applied for stall ${result.stall.stallNumber} with ${result.count} product(s).`,
      href: '/admin/vendors',
    });
    return result.interest;
  }

  async withdrawInterest(userId: string, interestId: string) {
    const { vendor } = await this.vendorOf(userId);
    const result = await this.prisma.$transaction(async (tx) => {
      const interest = await tx.expoStallInterest.findUnique({
        where: { id: interestId },
        include: { stall: { select: { id: true, stallNumber: true } } },
      });
      if (!interest || interest.vendorId !== vendor.id) throw new NotFoundException('Interest request not found.');
      if (!ACTIVE_INTEREST_STATUSES.includes(interest.status)) {
        throw new BadRequestException('Only pending or approved interest requests can be withdrawn.');
      }
      const now = new Date();
      const updated = await tx.expoStallInterest.update({
        where: { id: interestId },
        data: { status: STALL_INTEREST_STATUS.WITHDRAWN, cancelledAt: now },
      });
      await tx.expoStall.updateMany({
        where: { id: interest.stallId, heldByVendorId: vendor.id, vendorId: null },
        data: { heldByVendorId: null, heldUntil: null, holdKind: null },
      });
      await logVendorEvent(tx, vendor.id, `${vendor.businessName} withdrew interest from stall ${interest.stall.stallNumber}.`);
      return { updated, stallNumber: interest.stall.stallNumber };
    });

    await this.notifications?.notifyAdmins({
      category: 'APPROVAL',
      title: `Interest withdrawn: Stall ${result.stallNumber}`,
      message: `${vendor.businessName} withdrew their interest in stall ${result.stallNumber}.`,
      href: ADMIN_VENDOR_HREF(vendor.id),
    });
    return result.updated;
  }

  /** Vendor cancels their own confirmed/paid stall (no refund). Stall returns to AVAILABLE immediately. */
  async cancelConfirmedStall(userId: string, stallId: string, dto: CancelStallBookingDto) {
    const { vendor } = await this.vendorOf(userId);
    const reason = dto.reason?.trim() || null;
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      await this.lockVendor(tx, vendor.id);
      const stall = await tx.expoStall.findUnique({ where: { id: stallId } });
      if (!stall || stall.vendorId !== vendor.id) throw new NotFoundException('Booked stall not found.');

      await tx.expoStall.update({
        where: { id: stallId },
        data: { status: 'AVAILABLE', vendorId: null, allocatedAt: null, heldByVendorId: null, heldUntil: null, holdKind: null },
      });
      await tx.expoStallInterest.updateMany({
        where: { stallId, vendorId: vendor.id, status: STALL_INTEREST_STATUS.CONFIRMED },
        data: { status: STALL_INTEREST_STATUS.CANCELLED, cancelledAt: now, cancelReason: reason },
      });

      const remaining = await tx.expoStall.findFirst({ where: { vendorId: vendor.id }, orderBy: { allocatedAt: 'desc' } });
      if (remaining) {
        await tx.vendorProfile.update({ where: { id: vendor.id }, data: stallMirror(remaining, remaining.allocatedAt ?? now) });
      } else {
        await tx.vendorProfile.update({ where: { id: vendor.id }, data: { ...CLEARED_STALL_MIRROR, status: 'approved' } });
      }
      await logVendorEvent(
        tx,
        vendor.id,
        `${vendor.businessName} cancelled confirmed stall ${stall.stallNumber} (no refund policy).${reason ? ` Reason: ${reason}` : ''}`,
      );
      return { stallNumber: stall.stallNumber };
    });

    await this.notifications?.notifyAdmins({
      category: 'APPROVAL',
      title: `Booked stall cancelled: ${result.stallNumber}`,
      message: `${vendor.businessName} cancelled stall ${result.stallNumber} (no refund). It is now available again.`,
      href: '/admin/vendors',
    });
    return { success: true, stallNumber: result.stallNumber };
  }

  // ------------------------------------------------------------------ stall appeals (extra stalls > 2)

  async createAppeal(userId: string, dto: CreateStallAppealDto) {
    const { vendor } = await this.vendorOf(userId);
    if (vendor.status === 'pending' || vendor.status === 'rejected') {
      throw new BadRequestException('Your vendor profile must be approved before requesting extra stalls.');
    }
    const currentLimit = vendor.maxStallLimit ?? DEFAULT_MAX_STALL_LIMIT;
    if (dto.requestedLimit <= currentLimit) {
      throw new BadRequestException(`Your current stall limit is already ${currentLimit}. Request a higher limit.`);
    }
    const existingPending = await this.prisma.vendorStallAppeal.findFirst({
      where: { vendorId: vendor.id, status: STALL_APPEAL_STATUS.PENDING },
    });
    if (existingPending) {
      throw new ConflictException('You already have a pending extra-stall appeal. Please wait for the organisers to review it.');
    }

    const appeal = await this.prisma.vendorStallAppeal.create({
      data: { vendorId: vendor.id, requestedLimit: dto.requestedLimit, reason: dto.reason.trim() },
    });
    await logVendorEvent(this.prisma, vendor.id, `${vendor.businessName} requested permission for up to ${dto.requestedLimit} stalls: ${dto.reason.trim()}`);
    await this.notifications?.notifyAdmins({
      category: 'APPROVAL',
      title: `Extra stall appeal: ${vendor.businessName}`,
      message: `Requested limit: ${dto.requestedLimit} stalls (currently ${currentLimit}).`,
      href: ADMIN_VENDOR_HREF(vendor.id),
    });
    return appeal;
  }

  async listAllAppeals() {
    return this.prisma.vendorStallAppeal.findMany({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: {
        vendor: {
          select: {
            id: true,
            businessName: true,
            stallCategory: true,
            maxStallLimit: true,
            user: { select: IDENTITY_SELECT },
          },
        },
      },
    });
  }

  async reviewAppeal(appealId: string, dto: ReviewStallAppealDto, actor: VendorStaffActor) {
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const appeal = await tx.vendorStallAppeal.findUnique({ where: { id: appealId }, include: { vendor: true } });
      if (!appeal) throw new NotFoundException('Appeal not found.');
      if (appeal.status !== STALL_APPEAL_STATUS.PENDING) throw new BadRequestException('This appeal has already been decided.');
      const nextLimit = dto.approvedLimit ?? appeal.requestedLimit;
      const updated = await tx.vendorStallAppeal.update({
        where: { id: appealId },
        data: {
          status: dto.decision === 'APPROVE' ? STALL_APPEAL_STATUS.APPROVED : STALL_APPEAL_STATUS.REJECTED,
          adminNote: dto.note?.trim() || null,
          reviewedAt: now,
          reviewedBy: actor.email,
        },
      });
      if (dto.decision === 'APPROVE') {
        await tx.vendorProfile.update({ where: { id: appeal.vendorId }, data: { maxStallLimit: Math.max(nextLimit, appeal.vendor.maxStallLimit) } });
      }
      const line =
        dto.decision === 'APPROVE'
          ? `Extra stall appeal approved — new limit: ${nextLimit} stalls.${dto.note ? ` Note: ${dto.note}` : ''}`
          : `Extra stall appeal rejected.${dto.note ? ` Note: ${dto.note}` : ''}`;
      await logVendorEvent(tx, appeal.vendorId, line);
      return { updated, vendor: appeal.vendor, nextLimit, line };
    });

    await this.audit(actor, `VENDOR_STALL_APPEAL_${dto.decision}`, `${result.vendor.businessName}: ${result.line}`, result.vendor.id);
    await this.notifications?.notifyUser({
      userId: result.vendor.userId,
      category: 'APPROVAL',
      title: dto.decision === 'APPROVE' ? `Stall limit increased to ${result.nextLimit}` : 'Extra stall appeal not approved',
      message: dto.note?.trim() || result.line,
      href: VENDOR_HREF.stalls,
    });
    return result.updated;
  }

  // ------------------------------------------------------------------ stall interests (admin comparison & approval)

  async listStallInterests(stallId?: string) {
    await this.expireStaleInterests();
    const rows = await this.prisma.expoStallInterest.findMany({
      where: stallId ? { stallId } : undefined,
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
      include: {
        stall: {
          select: {
            id: true,
            stallNumber: true,
            expoZone: true,
            stallSize: true,
            fee: true,
            powerFee: true,
            gstNote: true,
            status: true,
            vendorId: true,
            raceCategory: { select: { id: true, distance: true, title: true } },
          },
        },
        vendor: {
          select: {
            id: true,
            businessName: true,
            stallCategory: true,
            categoryOther: true,
            status: true,
            fssaiNumber: true,
            complianceVerifiedAt: true,
            electricPowerRequired: true,
            maxStallLimit: true,
            user: { select: IDENTITY_SELECT },
            expoStalls: { select: { id: true, stallNumber: true } },
            stallInterests: {
              where: { status: { in: ACTIVE_INTEREST_STATUSES as string[] } },
              select: { id: true, stallId: true, status: true, stall: { select: { stallNumber: true } } },
            },
            documentRequests: { select: { id: true, title: true, status: true } },
          },
        },
      },
    });
    return rows.map((r) => ({
      ...r,
      otherAppliedStalls: r.vendor.stallInterests
        .filter((oi) => oi.stallId !== r.stallId)
        .map((oi) => ({ stallId: oi.stallId, stallNumber: oi.stall.stallNumber, status: oi.status })),
      ownedStallNumbers: r.vendor.expoStalls.map((s) => s.stallNumber),
    }));
  }

  async reviewStallInterest(interestId: string, dto: ReviewStallInterestDto, actor: VendorStaffActor) {
    await this.expireStaleInterests();
    const now = new Date();
    const note = dto.note?.trim() || null;

    const result = await this.prisma.$transaction(async (tx) => {
      const interest = await tx.expoStallInterest.findUnique({
        where: { id: interestId },
        include: { stall: true, vendor: true },
      });
      if (!interest) throw new NotFoundException('Stall interest not found.');
      if (interest.status !== STALL_INTEREST_STATUS.PENDING && !(dto.decision !== 'APPROVE' && interest.status === STALL_INTEREST_STATUS.APPROVED)) {
        throw new BadRequestException('This interest request cannot be updated in its current state.');
      }
      if (dto.decision === 'CHANGES' && !note) {
        throw new BadRequestException('Tell the vendor what changes you need.');
      }

      if (dto.decision === 'APPROVE') {
        if (interest.stall.status !== 'AVAILABLE' || interest.stall.vendorId) {
          throw new ConflictException(`Stall ${interest.stall.stallNumber} is no longer available.`);
        }
        // Only ONE approved vendor per stall at a time.
        const existingWinner = await tx.expoStallInterest.findFirst({
          where: { stallId: interest.stallId, status: STALL_INTEREST_STATUS.APPROVED, id: { not: interestId } },
          include: { vendor: { select: { businessName: true } } },
        });
        if (existingWinner) {
          throw new ConflictException(
            `${existingWinner.vendor.businessName} is already approved for stall ${interest.stall.stallNumber}. Wait for their 12-hour window to expire or reject them first.`,
          );
        }
        const expiresAt = new Date(now.getTime() + STALL_PAY_HOLD_HOURS * HOUR);
        const updated = await tx.expoStallInterest.update({
          where: { id: interestId },
          data: {
            status: STALL_INTEREST_STATUS.APPROVED,
            approvedAt: now,
            approvedBy: actor.email,
            paymentExpiresAt: expiresAt,
            decidedAt: now,
            adminNote: note,
          },
        });
        await tx.expoStall.update({
          where: { id: interest.stallId },
          data: { heldByVendorId: interest.vendorId, heldUntil: expiresAt, holdKind: STALL_HOLD_KIND.PAY },
        });
        const line = `Stall ${interest.stall.stallNumber} approved! Complete payment within ${STALL_PAY_HOLD_HOURS} hours (by ${expiresAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}).${note ? ` Note: ${note}` : ''}`;
        await logVendorEvent(tx, interest.vendorId, line);
        return { updated, interest, expiresAt, line };
      }

      if (dto.decision === 'CHANGES') {
        const updated = await tx.expoStallInterest.update({
          where: { id: interestId },
          data: { status: STALL_INTEREST_STATUS.PENDING, adminNote: note, decidedAt: now },
        });
        await tx.expoStall.updateMany({
          where: { id: interest.stallId, heldByVendorId: interest.vendorId, vendorId: null },
          data: { heldByVendorId: null, heldUntil: null, holdKind: null },
        });
        const line = `Changes requested for stall ${interest.stall.stallNumber}: ${note}`;
        await logVendorEvent(tx, interest.vendorId, line);
        return { updated, interest, expiresAt: null, line };
      }

      const updated = await tx.expoStallInterest.update({
        where: { id: interestId },
        data: { status: STALL_INTEREST_STATUS.REJECTED, decidedAt: now, adminNote: note },
      });
      await tx.expoStall.updateMany({
        where: { id: interest.stallId, heldByVendorId: interest.vendorId, vendorId: null },
        data: { heldByVendorId: null, heldUntil: null, holdKind: null },
      });
      const line = `Interest for stall ${interest.stall.stallNumber} was not approved.${note ? ` Note: ${note}` : ''}`;
      await logVendorEvent(tx, interest.vendorId, line);
      return { updated, interest, expiresAt: null, line };
    });

    await this.audit(
      actor,
      `VENDOR_STALL_INTEREST_${dto.decision}`,
      `${result.interest.vendor.businessName} — Stall ${result.interest.stall.stallNumber}: ${dto.decision}`,
      result.interest.vendorId,
    );
    await this.notifications?.notifyUser({
      userId: result.interest.vendor.userId,
      category: 'APPROVAL',
      title:
        dto.decision === 'APPROVE'
          ? `Approved: Stall ${result.interest.stall.stallNumber} — pay within ${STALL_PAY_HOLD_HOURS} hours`
          : dto.decision === 'CHANGES'
            ? `Changes requested for Stall ${result.interest.stall.stallNumber}`
            : `Stall ${result.interest.stall.stallNumber} interest not approved`,
      message: result.line,
      href: VENDOR_HREF.stalls,
    });
    return result.updated;
  }

  // ------------------------------------------------------------------ admin-requested documents

  async requestDocument(vendorId: string, dto: RequestVendorDocumentDto, actor: VendorStaffActor) {
    const vendor = await this.prisma.vendorProfile.findUnique({ where: { id: vendorId } });
    if (!vendor) throw new NotFoundException('Vendor not found.');
    const doc = await this.prisma.vendorDocumentRequest.create({
      data: {
        vendorId,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        requestedBy: actor.email,
        status: DOC_REQUEST_STATUS.REQUESTED,
      },
    });
    await logVendorEvent(this.prisma, vendorId, `Document requested by organisers: ${doc.title}${doc.description ? ` — ${doc.description}` : ''}.`);
    await this.audit(actor, 'VENDOR_DOC_REQUEST', `${vendor.businessName}: requested ${doc.title}`, vendorId);
    await this.notifications?.notifyUser({
      userId: vendor.userId,
      category: 'APPROVAL',
      title: `Document requested: ${doc.title}`,
      message: doc.description ?? 'Please upload the requested document from your Vendor Portal.',
      href: '/dashboard/vendor/compliance',
    });
    return doc;
  }

  async uploadRequestedDocument(userId: string, requestId: string, file: { buffer?: Buffer; originalname?: string } | undefined) {
    const { vendor } = await this.vendorOf(userId);
    if (!this.storage.privateConfigured) {
      throw new ServiceUnavailableException('Document upload is not set up yet. Please message the expo desk.');
    }
    if (!file?.buffer || file.buffer.length === 0) throw new BadRequestException('Choose a file to upload.');
    if (file.buffer.length > 5 * 1024 * 1024) throw new BadRequestException('The file must be 5 MB or smaller.');
    const detected = detectDocument(file.buffer);
    if (!detected) throw new BadRequestException('Upload a PDF, JPEG or PNG file.');

    const existing = await this.prisma.vendorDocumentRequest.findUnique({ where: { id: requestId } });
    if (!existing || existing.vendorId !== vendor.id) throw new NotFoundException('Document request not found.');

    const key = `vendor-docs/${vendor.id}/req-${requestId}-${randomUUID()}.${detected.ext}`;
    await this.storage.put('private', key, file.buffer, detected.contentType);
    const now = new Date();
    const safeName = (file.originalname ?? `document.${detected.ext}`).replace(/[^\w.-]+/g, '_').slice(0, 120);
    try {
      await this.prisma.vendorDocumentRequest.update({
        where: { id: requestId },
        data: {
          docKey: key,
          docType: detected.contentType,
          docFilename: safeName,
          uploadedAt: now,
          status: DOC_REQUEST_STATUS.UPLOADED,
        },
      });
    } catch (e) {
      await this.storage.delete('private', key);
      throw e;
    }
    if (existing.docKey && existing.docKey !== key) await this.storage.delete('private', existing.docKey);
    await logVendorEvent(this.prisma, vendor.id, `${vendor.businessName} uploaded requested document: ${existing.title}.`);
    await this.notifications?.notifyAdmins({
      category: 'APPROVAL',
      title: `Document uploaded: ${existing.title} (${vendor.businessName})`,
      message: `Review the uploaded document on ${vendor.businessName}'s vendor page.`,
      href: ADMIN_VENDOR_HREF(vendor.id),
    });
    return { success: true, uploadedAt: now, docFilename: safeName };
  }

  async reviewDocumentRequest(requestId: string, dto: ReviewVendorDocumentDto, actor: VendorStaffActor) {
    const now = new Date();
    const existing = await this.prisma.vendorDocumentRequest.findUnique({ where: { id: requestId }, include: { vendor: true } });
    if (!existing) throw new NotFoundException('Document request not found.');
    const status = dto.decision === 'VERIFY' ? DOC_REQUEST_STATUS.VERIFIED : DOC_REQUEST_STATUS.REJECTED;
    const note = dto.note?.trim() || null;
    const updated = await this.prisma.vendorDocumentRequest.update({
      where: { id: requestId },
      data: { status, adminNote: note, verifiedAt: dto.decision === 'VERIFY' ? now : null, verifiedBy: actor.email },
    });
    await logVendorEvent(
      this.prisma,
      existing.vendorId,
      `Document "${existing.title}" marked ${dto.decision === 'VERIFY' ? 'verified' : 'rejected — please re-upload'}.${note ? ` Note: ${note}` : ''}`,
    );
    await this.audit(actor, `VENDOR_DOC_${dto.decision}`, `${existing.vendor.businessName}: ${existing.title} (${status})`, existing.vendorId);
    await this.notifications?.notifyUser({
      userId: existing.vendor.userId,
      category: 'APPROVAL',
      title: dto.decision === 'VERIFY' ? `Document verified: ${existing.title}` : `Re-upload needed: ${existing.title}`,
      message: note ?? (dto.decision === 'VERIFY' ? 'The expo team verified your document.' : 'Please upload a clearer or valid copy.'),
      href: '/dashboard/vendor/compliance',
    });
    return updated;
  }

  async getRequestedDocumentFile(requestId: string) {
    const req = await this.prisma.vendorDocumentRequest.findUnique({ where: { id: requestId } });
    if (!req?.docKey) throw new NotFoundException('No document uploaded yet.');
    if (!this.storage.privateConfigured) throw new ServiceUnavailableException('Document storage is not set up.');
    const file = await this.storage.get('private', req.docKey);
    if (!file) throw new NotFoundException('Document file is missing from storage.');
    return { body: file.body, contentType: req.docType ?? file.contentType ?? 'application/octet-stream', filename: req.docFilename ?? 'document' };
  }

  // ------------------------------------------------------------------ admin: move paid vendor to another stall

  async moveVendorStall(vendorId: string, fromStallId: string, dto: MoveVendorStallDto, actor: VendorStaffActor) {
    const reason = dto.reason?.trim() || null;
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const vendor = await tx.vendorProfile.findUnique({ where: { id: vendorId } });
      if (!vendor) throw new NotFoundException('Vendor not found.');
      const fromStall = await tx.expoStall.findUnique({ where: { id: fromStallId } });
      if (!fromStall || fromStall.vendorId !== vendorId) throw new BadRequestException('Source stall does not belong to this vendor.');
      const target = await tx.expoStall.findUnique({ where: { id: dto.targetStallId } });
      if (!target) throw new NotFoundException('Target stall not found.');
      if (target.id === fromStall.id) throw new BadRequestException('Choose a different target stall.');
      if (target.status !== 'AVAILABLE' || target.vendorId) throw new ConflictException(`Target stall ${target.stallNumber} is not available.`);

      await tx.expoStall.update({
        where: { id: fromStall.id },
        data: { status: 'AVAILABLE', vendorId: null, allocatedAt: null, heldByVendorId: null, heldUntil: null, holdKind: null },
      });
      const updatedTarget = await tx.expoStall.update({
        where: { id: target.id },
        data: { status: 'ALLOCATED', vendorId, allocatedAt: fromStall.allocatedAt ?? now, heldByVendorId: null, heldUntil: null, holdKind: null },
      });
      await tx.vendorStallOrder.updateMany({
        where: { vendorId, stallId: fromStall.id, status: STALL_ORDER_STATUS.PAID },
        data: { stallId: target.id, stallNumber: target.stallNumber },
      });
      await tx.expoStallInterest.updateMany({
        where: { vendorId, stallId: fromStall.id, status: STALL_INTEREST_STATUS.CONFIRMED },
        data: { stallId: target.id },
      });
      await tx.vendorProfile.update({
        where: { id: vendorId },
        data: stallMirror(updatedTarget, updatedTarget.allocatedAt ?? now),
      });
      await logVendorEvent(
        tx,
        vendorId,
        `Moved from stall ${fromStall.stallNumber} to stall ${target.stallNumber} by the organisers (no new payment).${reason ? ` Reason: ${reason}` : ''}`,
      );
      return { vendor, fromNumber: fromStall.stallNumber, toNumber: target.stallNumber, zone: target.expoZone };
    });

    await this.audit(
      actor,
      'MOVE_VENDOR_STALL',
      `${result.vendor.businessName}: moved ${result.fromNumber} → ${result.toNumber}${reason ? ` (${reason})` : ''}`,
      vendorId,
    );
    await this.notifications?.notifyUser({
      userId: result.vendor.userId,
      category: 'APPROVAL',
      title: `Stall moved: ${result.fromNumber} → ${result.toNumber}`,
      message: `Your booked stall was moved to ${result.toNumber} (${result.zone}) with no extra payment.${reason ? ` Reason: ${reason}` : ''}`,
      href: '/dashboard/vendor/stall',
    });
    return { success: true, fromStallNumber: result.fromNumber, toStallNumber: result.toNumber };
  }
}
