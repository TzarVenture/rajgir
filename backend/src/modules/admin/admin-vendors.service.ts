import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService } from '../storage/storage.service';
import { IDENTITY_SELECT } from '../users/users.service';
import { gstShareOfInclusive } from '../../common/constants/payments';
import { STALL_HOLD_KIND, STALL_ORDER_STATUS, categoryAllowed } from '../../common/constants/vendors';
import { releaseVendorStall, stallMirror } from '../registrations/vendor-stalls.util';
import { AdminActor, AdminService } from './admin.service';
import {
  AllocateVendorStallDto,
  ExpoStallStatusDto,
  MarkRefundedDto,
  ReleaseExpoStallsDto,
  UnassignStallDto,
  UpdateExpoStallDto,
  VendorComplianceDto,
} from './dto/admin-vendors.dto';
import { logVendorEvent } from '../registrations/vendor-ops.service';

const VENDOR_SUMMARY = { id: true, businessName: true, stallCategory: true, categoryOther: true, user: { select: IDENTITY_SELECT } } as const;

/**
 * Admin side of the expo: vendor stall allocation, stall inventory, stall payments/refunds and vendor compliance.
 * Every change is audited and the vendor is notified, so admin and vendor portal always show the same state.
 */
@Injectable()
export class AdminVendorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly admin: AdminService,
    private readonly storage: StorageService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private activeHold(stall: { heldUntil: Date | null }) {
    return !!stall.heldUntil && stall.heldUntil > new Date();
  }

  // ---------------------------------------------------------------- allocation

  /**
   * Gives a vendor a stall from the inventory (or adds a new stall number to it). The stall must be free: never
   * sold, not in another vendor's checkout. The vendor's previous stall, if any, goes back on sale (a paid order stays
   * valid: it moves with the vendor).
   */
  async allocateVendorStall(vendorId: string, dto: AllocateVendorStallDto, actor: AdminActor) {
    const stallNumber = dto.stallNumber.trim();
    const moveInSlot = dto.moveInSlot?.trim() || null;
    const adminNotes = dto.adminNotes?.trim() || null;

    const result = await this.prisma.$transaction(async (tx) => {
      const vendor = await tx.vendorProfile.findUnique({ where: { id: vendorId }, include: { expoStall: true } });
      if (!vendor) throw new NotFoundException('Vendor not found');
      if (vendor.status === 'rejected') throw new BadRequestException('Re-approve this vendor before allocating a stall.');

      let stall = await tx.expoStall.findUnique({ where: { stallNumber } });
      if (stall && stall.vendorId && stall.vendorId !== vendor.id) {
        throw new ConflictException(`Stall ${stallNumber} already belongs to another vendor. Unassign it first.`);
      }
      if (stall && !stall.vendorId && stall.heldByVendorId && stall.heldByVendorId !== vendor.id && this.activeHold(stall)) {
        throw new ConflictException(`A vendor is paying for stall ${stallNumber} right now. Try again in a few minutes.`);
      }

      const now = new Date();
      if (!stall) {
        // A new number joins the inventory with its real price, so it sells correctly if it is ever freed again.
        if (!dto.fee) throw new BadRequestException(`Stall ${stallNumber} is new: enter its fee so it can be sold if it is ever freed.`);
        stall = await tx.expoStall.create({
          data: {
            stallNumber,
            expoZone: dto.expoZone?.trim() || 'Main Expo Hall',
            stallSize: vendor.stallSize,
            fee: dto.fee,
            moveInSlot,
            notes: 'Allocated by the organisers',
            status: 'ALLOCATED',
            vendorId: vendor.id,
            allocatedAt: now,
          },
        });
      } else {
        stall = await tx.expoStall.update({
          where: { id: stall.id },
          data: {
            status: 'ALLOCATED',
            vendorId: vendor.id,
            allocatedAt: stall.vendorId === vendor.id ? stall.allocatedAt ?? now : now,
            heldByVendorId: null,
            heldUntil: null,
            holdKind: null,
            ...(moveInSlot ? { moveInSlot } : {}),
          },
        });
      }

      const previous = vendor.expoStall && vendor.expoStall.id !== stall.id ? vendor.expoStall : null;
      if (previous) {
        await tx.expoStall.update({
          where: { id: previous.id },
          data: { status: 'AVAILABLE', vendorId: null, allocatedAt: null },
        });
        // A paid order follows the vendor to the new stall.
        await tx.vendorStallOrder.updateMany({
          where: { vendorId: vendor.id, stallId: previous.id, status: STALL_ORDER_STATUS.PAID },
          data: { stallId: stall.id, stallNumber: stall.stallNumber },
        });
      }

      const updated = await tx.vendorProfile.update({
        where: { id: vendor.id },
        data: { ...stallMirror(stall, now), adminNotes: adminNotes ?? vendor.adminNotes, moveInSlot: moveInSlot ?? stall.moveInSlot },
      });
      // Allocating also approves a pending account (rejected vendors were refused above).
      await tx.user.updateMany({ where: { id: vendor.userId, status: 'PENDING_APPROVAL' }, data: { status: 'ACTIVE' } });
      return { vendor: updated, stall, previous: previous?.stallNumber ?? null };
    });

    await this.admin.recordAuditLog(
      actor,
      'ALLOCATE_VENDOR_STALL',
      'VENDOR',
      `Allocated stall ${result.stall.stallNumber} (${result.stall.expoZone}) to ${result.vendor.businessName}${result.previous ? `, released ${result.previous}` : ''}`,
      vendorId,
    );
    await this.notifications?.notifyUser({
      userId: result.vendor.userId,
      category: 'APPROVAL',
      title: `Expo stall ${result.stall.stallNumber} allocated`,
      message: `${result.vendor.businessName} has stall ${result.stall.stallNumber} in ${result.stall.expoZone}${result.vendor.moveInSlot ? ` — move-in: ${result.vendor.moveInSlot}` : ''}.`,
      href: '/dashboard/vendor/stall',
    });
    return { success: true, vendor: result.vendor, stall: result.stall };
  }

  /** Takes a stall back from its vendor (cancellation, wrong stall). Optionally flags their payment for refund. */
  async unassignStall(stallId: string, dto: UnassignStallDto, actor: AdminActor) {
    const stall = await this.prisma.expoStall.findUnique({ where: { id: stallId }, include: { vendor: { select: { id: true, userId: true, businessName: true, status: true } } } });
    if (!stall) throw new NotFoundException('Expo stall not found');
    if (!stall.vendor) throw new BadRequestException(`Stall ${stall.stallNumber} is not assigned to a vendor.`);
    const vendor = stall.vendor;
    const reason = dto.reason?.trim();

    const released = await this.prisma.$transaction((tx) =>
      releaseVendorStall(tx, vendor.id, {
        refundReason: dto.refund ? `Stall ${stall.stallNumber} cancelled by the organisers${reason ? `: ${reason}` : ''}.` : undefined,
        nextVendorStatus: vendor.status === 'rejected' ? undefined : 'approved',
      }),
    );

    await this.admin.recordAuditLog(
      actor,
      'UNASSIGN_EXPO_STALL',
      'EXPO_STALL',
      `Took stall ${stall.stallNumber} back from ${vendor.businessName}${dto.refund ? ` (${released.refundsFlagged} payment(s) flagged for refund)` : ''}${reason ? ` — ${reason}` : ''}`,
      stallId,
    );
    await this.notifications?.notifyUser({
      userId: vendor.userId,
      category: 'APPROVAL',
      title: `Stall ${stall.stallNumber} was withdrawn`,
      message: `The organisers withdrew stall ${stall.stallNumber}${reason ? `: ${reason}` : '.'}${released.refundsFlagged ? ' Your stall fee will be refunded.' : ' You can book another released stall.'}`,
      href: released.refundsFlagged ? '/dashboard/vendor/payments' : '/dashboard/vendor/stalls',
    });
    return { success: true, ...released };
  }

  // ---------------------------------------------------------------- inventory

  async listExpoStalls() {
    const stalls = await this.prisma.expoStall.findMany({
      orderBy: [{ status: 'asc' }, { stallNumber: 'asc' }],
      include: { vendor: { select: VENDOR_SUMMARY } },
    });
    const now = new Date();
    const live = (s: { vendorId: string | null; heldUntil: Date | null }) => !s.vendorId && !!s.heldUntil && s.heldUntil > now;
    // Who is holding each free stall (a hold is not a foreign key, so look the vendors up).
    const holderIds = [...new Set(stalls.filter(live).map((s) => s.heldByVendorId).filter((id): id is string => !!id))];
    const holders = holderIds.length
      ? await this.prisma.vendorProfile.findMany({ where: { id: { in: holderIds } }, select: { id: true, businessName: true, productsStatus: true } })
      : [];
    return stalls.map((s) => {
      const held = live(s);
      const kind = held ? s.holdKind ?? STALL_HOLD_KIND.CHECKOUT : null;
      return {
        ...s,
        inCheckout: held && kind === STALL_HOLD_KIND.CHECKOUT,
        holdState: kind,
        heldBy: held ? holders.find((h) => h.id === s.heldByVendorId) ?? null : null,
      };
    });
  }

  /**
   * Edits one stall. Number, zone, size, category, rate and power charge change only while no vendor owns it, and
   * the rate not while a vendor is in checkout for it. Move-in time and notes can always change (the owner is told).
   * A vendor holding the stall for review or payment is told about a new price; one whose category no longer fits
   * loses the hold. Refused if the stall changed after the editor opened it.
   */
  async updateExpoStall(id: string, dto: UpdateExpoStallDto, actor: AdminActor) {
    const stall = await this.prisma.expoStall.findUnique({ where: { id }, include: { vendor: { select: { id: true, userId: true, businessName: true } } } });
    if (!stall) throw new NotFoundException('Expo stall not found');
    if (dto.version && stall.updatedAt.toISOString() !== dto.version) {
      throw new ConflictException('This stall was changed by someone else after you opened it. Reload to see the latest version.');
    }

    const next = {
      stallNumber: dto.stallNumber !== undefined ? dto.stallNumber.trim() : stall.stallNumber,
      expoZone: dto.expoZone !== undefined ? dto.expoZone.trim() : stall.expoZone,
      stallSize: dto.stallSize ?? stall.stallSize,
      allowedCategory: dto.allowedCategory !== undefined ? dto.allowedCategory?.trim() || null : stall.allowedCategory,
      fee: dto.fee ?? stall.fee,
      powerFee: dto.powerFee !== undefined ? dto.powerFee : stall.powerFee,
      moveInSlot: dto.moveInSlot !== undefined ? dto.moveInSlot?.trim() || null : stall.moveInSlot,
      notes: dto.notes !== undefined ? dto.notes?.trim() || null : stall.notes,
    };
    const changed = (Object.keys(next) as Array<keyof typeof next>).filter((k) => next[k] !== stall[k]);
    if (changed.length === 0) return stall;
    const locked = changed.filter((k) => k !== 'moveInSlot' && k !== 'notes');
    if (stall.vendorId && locked.length) {
      throw new ConflictException(`Stall ${stall.stallNumber} belongs to ${stall.vendor?.businessName ?? 'a vendor'}. Only the move-in time and notes can change; unassign it first to change the rest.`);
    }
    const held = !stall.vendorId && !!stall.heldByVendorId && this.activeHold(stall);
    const priceChanged = changed.includes('fee') || changed.includes('powerFee');
    if (held && (stall.holdKind ?? STALL_HOLD_KIND.CHECKOUT) === STALL_HOLD_KIND.CHECKOUT && priceChanged) {
      throw new ConflictException(`A vendor is paying for stall ${stall.stallNumber} right now. Try again in a few minutes.`);
    }
    if (changed.includes('stallNumber')) {
      const clash = await this.prisma.expoStall.findUnique({ where: { stallNumber: next.stallNumber } });
      if (clash && clash.id !== stall.id) throw new ConflictException(`Stall number ${next.stallNumber} is already in the inventory.`);
    }

    // Does the vendor holding it still fit the category?
    let holder: { id: string; userId: string; businessName: string; stallCategory: string } | null = null;
    if (held) holder = await this.prisma.vendorProfile.findUnique({ where: { id: stall.heldByVendorId! }, select: { id: true, userId: true, businessName: true, stallCategory: true } });
    const dropHold = !!holder && !categoryAllowed(next.allowedCategory, holder.stallCategory);

    const saved = await this.prisma.expoStall.updateMany({
      where: { id, updatedAt: stall.updatedAt },
      data: { ...next, ...(dropHold ? { heldByVendorId: null, heldUntil: null, holdKind: null } : {}) },
    });
    if (saved.count === 0) throw new ConflictException('This stall was changed by someone else after you opened it. Reload to see the latest version.');
    if (stall.vendor && changed.includes('moveInSlot')) {
      await this.prisma.vendorProfile.update({ where: { id: stall.vendor.id }, data: { moveInSlot: next.moveInSlot } });
    }

    const summary = changed.map((k) => `${k}: ${stall[k] ?? '—'} → ${next[k] ?? '—'}`).join('; ');
    await this.admin.recordAuditLog(actor, 'UPDATE_EXPO_STALL', 'EXPO_STALL', `Stall ${stall.stallNumber}: ${summary}`, id);

    const notices: Promise<unknown>[] = [];
    if (stall.vendor && (changed.includes('moveInSlot') || changed.includes('notes'))) {
      const line = `Stall ${next.stallNumber} details updated by the organisers${changed.includes('moveInSlot') ? ` — move-in: ${next.moveInSlot ?? 'to be announced'}` : ''}.`;
      notices.push(logVendorEvent(this.prisma, stall.vendor.id, line));
      if (this.notifications) {
        notices.push(this.notifications.notifyUser({ userId: stall.vendor.userId, category: 'APPROVAL', title: `Stall ${next.stallNumber} updated`, message: line, href: '/dashboard/vendor/stall' }));
      }
    }
    if (holder && (priceChanged || dropHold)) {
      const line = dropHold
        ? `Stall ${next.stallNumber} is now reserved for "${next.allowedCategory}" vendors, so it is no longer held for you. Please pick another stall.`
        : `The price of stall ${next.stallNumber} you are holding changed to ₹${next.fee.toLocaleString('en-IN')}${next.powerFee == null ? ' (no power point)' : next.powerFee ? ` + ₹${next.powerFee.toLocaleString('en-IN')} for power` : ''}.`;
      notices.push(logVendorEvent(this.prisma, holder.id, line));
      if (this.notifications) {
        notices.push(this.notifications.notifyUser({ userId: holder.userId, category: 'APPROVAL', title: `Stall ${next.stallNumber} changed`, message: line, href: '/dashboard/vendor/stalls' }));
      }
    }
    await Promise.all(notices);
    return this.prisma.expoStall.findUnique({ where: { id } });
  }

  /** Adds stall numbers to the inventory for vendors to buy (numbers already in the inventory are skipped). */
  async releaseExpoStalls(dto: ReleaseExpoStallsDto, actor: AdminActor) {
    const uniqueNumbers = Array.from(new Set(dto.stallNumbers.map((s) => s.trim()).filter(Boolean)));
    if (uniqueNumbers.length === 0) throw new BadRequestException('Enter at least one stall number to release.');
    if (uniqueNumbers.some((n) => n.length > 32)) throw new BadRequestException('Stall numbers can be at most 32 characters.');

    const existing = await this.prisma.expoStall.findMany({ where: { stallNumber: { in: uniqueNumbers } }, select: { stallNumber: true } });
    const existingSet = new Set(existing.map((e) => e.stallNumber));
    const toCreate = uniqueNumbers.filter((n) => !existingSet.has(n));
    const skippedNumbers = uniqueNumbers.filter((n) => existingSet.has(n));

    if (toCreate.length > 0) {
      await this.prisma.expoStall.createMany({
        data: toCreate.map((stallNumber) => ({
          stallNumber,
          expoZone: dto.expoZone.trim(),
          stallSize: dto.stallSize,
          allowedCategory: dto.allowedCategory?.trim() || null,
          fee: dto.fee,
          moveInSlot: dto.moveInSlot?.trim() || null,
          notes: dto.notes?.trim() || null,
          powerFee: dto.powerFee === undefined ? 0 : dto.powerFee,
          status: 'AVAILABLE',
        })),
        skipDuplicates: true,
      });
      await this.admin.recordAuditLog(
        actor,
        'RELEASE_EXPO_STALLS',
        'EXPO_STALL',
        `Released ${toCreate.length} stall(s): ${toCreate.join(', ')} (₹${dto.fee}, ${dto.expoZone}, ${dto.stallSize}${dto.allowedCategory ? `, ${dto.allowedCategory} only` : ''})`,
      );
      // Tell approved vendors without a stall that new stalls are on sale.
      const waiting = await this.prisma.vendorProfile.findMany({ where: { status: 'approved', expoStall: null }, select: { userId: true } });
      if (waiting.length > 0) {
        await this.notifications?.notifyUsers({
          userIds: waiting.map((w) => w.userId),
          category: 'APPROVAL',
          title: 'New expo stalls released',
          message: `${toCreate.length} new stall(s) in ${dto.expoZone} are open for booking.`,
          href: '/dashboard/vendor/stalls',
        });
      }
    }
    return { success: true, createdCount: toCreate.length, createdNumbers: toCreate, skippedNumbers };
  }

  async updateExpoStallStatus(id: string, dto: ExpoStallStatusDto, actor: AdminActor) {
    const stall = await this.prisma.expoStall.findUnique({ where: { id } });
    if (!stall) throw new NotFoundException('Expo stall not found');
    if (stall.status === 'ALLOCATED' || stall.vendorId) {
      throw new ConflictException(`Stall ${stall.stallNumber} belongs to a vendor. Unassign it first.`);
    }
    if (dto.status === 'DISABLED' && this.activeHold(stall)) {
      throw new ConflictException(`A vendor is paying for stall ${stall.stallNumber} right now. Try again in a few minutes.`);
    }
    const updated = await this.prisma.expoStall.update({ where: { id }, data: { status: dto.status } });
    await this.admin.recordAuditLog(actor, 'UPDATE_EXPO_STALL_STATUS', 'EXPO_STALL', `Stall ${updated.stallNumber} marked ${dto.status}`, id);
    return updated;
  }

  /** Deletes a stall nobody owns or is paying for. Its past orders are kept (stall link set to null). */
  async deleteExpoStall(id: string, actor: AdminActor) {
    const stall = await this.prisma.expoStall.findUnique({ where: { id } });
    if (!stall) throw new NotFoundException('Expo stall not found');
    if (stall.status === 'ALLOCATED' || stall.vendorId) {
      throw new ConflictException(`Stall ${stall.stallNumber} belongs to a vendor. Unassign it first.`);
    }
    if (this.activeHold(stall)) {
      throw new ConflictException(`A vendor is paying for stall ${stall.stallNumber} right now. Disable it later instead.`);
    }
    await this.prisma.expoStall.delete({ where: { id } });
    await this.admin.recordAuditLog(actor, 'DELETE_EXPO_STALL', 'EXPO_STALL', `Deleted stall ${stall.stallNumber}`, id);
    return { success: true };
  }

  // ---------------------------------------------------------------- payments & refunds

  async listStallOrders() {
    const orders = await this.prisma.vendorStallOrder.findMany({
      where: { status: { not: STALL_ORDER_STATUS.CREATED } },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 1000,
      include: { stall: { select: { id: true, stallNumber: true, expoZone: true } }, vendor: { select: VENDOR_SUMMARY } },
    });
    return orders.map((o) => {
      const amount = Math.round(o.amountPaise / 100);
      return { ...o, amount, gstAmount: gstShareOfInclusive(amount) };
    });
  }

  /** Records a refund the admin made in the Razorpay dashboard (this app never moves money by itself). */
  async markStallOrderRefunded(id: string, dto: MarkRefundedDto, actor: AdminActor) {
    const order = await this.prisma.vendorStallOrder.findUnique({ where: { id }, include: { vendor: { select: { userId: true } } } });
    if (!order) throw new NotFoundException('Stall payment not found');
    if (order.status !== STALL_ORDER_STATUS.REFUND_DUE && order.status !== STALL_ORDER_STATUS.PAID) {
      throw new BadRequestException('Only a paid or refund-due stall payment can be marked refunded.');
    }
    if (order.status === STALL_ORDER_STATUS.PAID && order.stallId) {
      const owns = await this.prisma.expoStall.findFirst({ where: { id: order.stallId, vendorId: order.vendorId ?? undefined } });
      if (owns) throw new BadRequestException('This vendor still holds the stall. Unassign it (with refund) first.');
    }

    const reference = dto.reference.trim();
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.vendorStallOrder.update({
        where: { id },
        data: { status: STALL_ORDER_STATUS.REFUNDED, refundedAt: now, refundReference: reference, refundNote: dto.note?.trim() || null },
      });
      if (order.providerPaymentId) {
        await tx.paymentTransaction.updateMany({
          where: { referenceCode: order.providerPaymentId },
          data: { status: 'REFUNDED', notes: `Expo stall ${order.stallNumber ?? ''} refunded (${reference})`.slice(0, 300) },
        });
      }
    });

    await this.admin.recordAuditLog(actor, 'REFUND_STALL_PAYMENT', 'EXPO_STALL', `Refunded stall payment ${order.receipt} (${reference})`, id);
    if (order.vendor?.userId) {
      await this.notifications?.notifyUser({
        userId: order.vendor.userId,
        category: 'PAYMENT',
        title: 'Stall fee refunded',
        message: `₹${Math.round(order.amountPaise / 100).toLocaleString('en-IN')} for stall ${order.stallNumber ?? ''} was refunded (ref ${reference}). Banks take 5–7 working days.`,
        href: '/dashboard/vendor/payments',
      });
    }
    return { success: true };
  }

  // ---------------------------------------------------------------- compliance

  async setCompliance(vendorId: string, dto: VendorComplianceDto, actor: AdminActor) {
    const vendor = await this.prisma.vendorProfile.findUnique({ where: { id: vendorId } });
    if (!vendor) throw new NotFoundException('Vendor not found');
    if (dto.verified && !vendor.fssaiNumber && !vendor.fssaiDocKey) {
      throw new BadRequestException('Nothing to verify yet: the vendor has no FSSAI number or certificate on file.');
    }
    const note = dto.note?.trim() || null;
    await this.prisma.vendorProfile.update({
      where: { id: vendorId },
      data: { complianceVerifiedAt: dto.verified ? new Date() : null, complianceNote: note },
    });
    await this.admin.recordAuditLog(actor, dto.verified ? 'VERIFY_VENDOR_COMPLIANCE' : 'FLAG_VENDOR_COMPLIANCE', 'VENDOR', `${vendor.businessName}: compliance ${dto.verified ? 'verified' : 'needs attention'}${note ? ` — ${note}` : ''}`, vendorId);
    await this.notifications?.notifyUser({
      userId: vendor.userId,
      category: 'APPROVAL',
      title: dto.verified ? 'Food-safety compliance verified' : 'Compliance needs your attention',
      message: dto.verified ? 'The expo team verified your FSSAI details.' : note ?? 'Please check your FSSAI number and certificate.',
      href: '/dashboard/vendor/compliance',
    });
    return { success: true };
  }

  /** Streams a vendor's FSSAI certificate from the private bucket to staff. */
  async fssaiDocument(vendorId: string) {
    const vendor = await this.prisma.vendorProfile.findUnique({ where: { id: vendorId }, select: { fssaiDocKey: true, fssaiDocType: true, businessName: true } });
    if (!vendor?.fssaiDocKey) throw new NotFoundException('This vendor has not uploaded a certificate.');
    if (!this.storage.privateConfigured) throw new ServiceUnavailableException('Document storage is not set up.');
    const file = await this.storage.get('private', vendor.fssaiDocKey);
    if (!file) throw new NotFoundException('The certificate file is missing from storage.');
    const ext = vendor.fssaiDocKey.split('.').pop() ?? 'bin';
    const safeName = vendor.businessName.replace(/[^\w.-]+/g, '_').slice(0, 60) || 'vendor';
    return { body: file.body, contentType: vendor.fssaiDocType ?? file.contentType ?? 'application/octet-stream', filename: `${safeName}-fssai.${ext}` };
  }
}

export type AdminStallOrder = Prisma.PromiseReturnType<AdminVendorsService['listStallOrders']>[number];
