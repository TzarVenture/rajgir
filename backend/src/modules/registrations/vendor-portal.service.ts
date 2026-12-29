import { BadRequestException, ForbiddenException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService } from '../storage/storage.service';
import { gstShareOfInclusive } from '../../common/constants/payments';
import { categoryAllowed, isFoodVendor, ACTIVE_INTEREST_STATUSES, DEFAULT_MAX_STALL_LIMIT } from '../../common/constants/vendors';
import { detectDocument } from './vendor-stalls.util';

export const MAX_VENDOR_DOC_BYTES = 5 * 1024 * 1024;

/** The vendor's own side of the expo: stall marketplace, payments & receipts, FSSAI certificate. */
@Injectable()
export class VendorPortalService {
  private readonly logger = new Logger(VendorPortalService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
  ) {}

  private async vendorFor(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        status: true,
        vendorProfile: {
          include: {
            expoStalls: {
              orderBy: { stallNumber: 'asc' },
              include: { raceCategory: { select: { id: true, distance: true, title: true } } },
            },
          },
        },
      },
    });
    if (!user || user.role !== Role.VENDOR || !user.vendorProfile) {
      throw new ForbiddenException('Only vendor accounts can use the expo vendor portal.');
    }
    return { accountStatus: user.status, vendor: user.vendorProfile };
  }

  /** Released stalls with interest status, race category, GST breakdown, and vendor's allocated stalls. */
  async listStalls(userId: string) {
    const { accountStatus, vendor } = await this.vendorFor(userId);
    const now = new Date();
    const [available, myInterests, myProducts] = await Promise.all([
      this.prisma.expoStall.findMany({
        where: { status: { in: ['AVAILABLE', 'ALLOCATED'] } },
        orderBy: [{ status: 'asc' }, { stallNumber: 'asc' }],
        include: { raceCategory: { select: { id: true, distance: true, title: true } } },
      }),
      this.prisma.expoStallInterest.findMany({
        where: { vendorId: vendor.id },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.vendorProduct.findMany({
        where: { vendorId: vendor.id },
        orderBy: { createdAt: 'asc' },
        select: { id: true, name: true, kind: true, priceMin: true, priceMax: true, status: true },
      }),
    ]);
    const food = isFoodVendor(vendor.stallCategory, vendor.stallSize);
    const activeInterestCount = myInterests.filter((i) => ACTIVE_INTEREST_STATUSES.includes(i.status)).length;
    const ownedStalls = vendor.expoStalls.length;
    const maxStallLimit = vendor.maxStallLimit ?? DEFAULT_MAX_STALL_LIMIT;

    return {
      vendorStatus: vendor.status,
      accountStatus,
      vendor: {
        businessName: vendor.businessName,
        stallCategory: vendor.stallCategory,
        categoryOther: vendor.categoryOther,
        stallSize: vendor.stallSize,
        isFood: food,
        fssaiNumber: vendor.fssaiNumber,
        hasFssaiDocument: Boolean(vendor.fssaiDocKey),
        complianceVerifiedAt: vendor.complianceVerifiedAt,
        electricPowerRequired: vendor.electricPowerRequired,
        productsStatus: vendor.productsStatus,
        maxStallLimit,
        usedSlots: activeInterestCount + ownedStalls,
        ownedStalls,
        activeInterestCount,
      },
      allocatedStall: vendor.expoStalls[0] ?? null,
      allocatedStalls: vendor.expoStalls,
      products: myProducts,
      availableStalls: available
        .filter((s) => s.status === 'AVAILABLE' || s.vendorId === vendor.id || myInterests.some((i) => i.stallId === s.id))
        .map((s) => {
          const myInterest = myInterests.find((i) => i.stallId === s.id) ?? null;
          const total = s.fee + (vendor.electricPowerRequired ? s.powerFee ?? 0 : 0);
          return {
            ...s,
            eligible: categoryAllowed(s.allowedCategory, vendor.stallCategory),
            matchesRequestedSize: s.stallSize === vendor.stallSize,
            heldByMe: s.heldByVendorId === vendor.id && !!s.heldUntil && s.heldUntil > now,
            ownedByMe: s.vendorId === vendor.id,
            powerAvailable: s.powerFee != null,
            total,
            gstAmount: gstShareOfInclusive(total),
            myInterest: myInterest
              ? {
                  id: myInterest.id,
                  status: myInterest.status,
                  paymentExpiresAt: myInterest.paymentExpiresAt,
                  adminNote: myInterest.adminNote,
                  vendorNote: myInterest.vendorNote,
                  productSnapshot: myInterest.productSnapshot,
                  createdAt: myInterest.createdAt,
                }
              : null,
          };
        }),
    };
  }

  /** Every stall payment of this vendor, newest first, with the GST share for the receipt. */
  async listOrders(userId: string) {
    const { vendor } = await this.vendorFor(userId);
    const orders = await this.prisma.vendorStallOrder.findMany({
      where: { vendorId: vendor.id, status: { not: 'CREATED' } },
      orderBy: { createdAt: 'desc' },
      include: { stall: { select: { stallNumber: true, expoZone: true, stallSize: true } } },
    });
    return orders.map((o) => {
      const amount = Math.round(o.amountPaise / 100);
      return {
        id: o.id,
        receipt: o.receipt,
        stallNumber: o.stall?.stallNumber ?? o.stallNumber,
        expoZone: o.stall?.expoZone ?? null,
        stallSize: o.stall?.stallSize ?? null,
        amount,
        powerFee: Math.round(o.powerFeePaise / 100),
        gstAmount: gstShareOfInclusive(amount),
        currency: o.currency,
        status: o.status,
        providerOrderId: o.providerOrderId,
        providerPaymentId: o.providerPaymentId,
        method: o.method,
        paidAt: o.paidAt,
        failureReason: o.failureReason,
        refundedAt: o.refundedAt,
        refundReference: o.refundReference,
        createdAt: o.createdAt,
      };
    });
  }

  async uploadFssaiDocument(userId: string, file: { buffer?: Buffer } | undefined) {
    if (!this.storage.privateConfigured) {
      throw new ServiceUnavailableException('Document upload is not set up yet. Please email your certificate to the expo desk.');
    }
    if (!file?.buffer || file.buffer.length === 0) throw new BadRequestException('Choose your FSSAI certificate to upload.');
    if (file.buffer.length > MAX_VENDOR_DOC_BYTES) throw new BadRequestException('The certificate must be 5 MB or smaller.');
    const doc = detectDocument(file.buffer);
    if (!doc) throw new BadRequestException('Upload a PDF, JPEG or PNG file.');

    const { vendor } = await this.vendorFor(userId);
    const key = `vendor-docs/${vendor.id}/fssai-${randomUUID()}.${doc.ext}`;
    await this.storage.put('private', key, file.buffer, doc.contentType);
    const uploadedAt = new Date();
    try {
      await this.prisma.vendorProfile.update({
        where: { id: vendor.id },
        data: { fssaiDocKey: key, fssaiDocType: doc.contentType, fssaiDocUploadedAt: uploadedAt, complianceVerifiedAt: null },
      });
    } catch (e) {
      await this.storage.delete('private', key);
      throw e;
    }
    if (vendor.fssaiDocKey && vendor.fssaiDocKey !== key) await this.storage.delete('private', vendor.fssaiDocKey);

    await this.notifications.notifyAdmins({
      category: 'APPROVAL',
      title: `FSSAI certificate uploaded: ${vendor.businessName}`,
      message: 'A vendor uploaded a new FSSAI certificate. Check it and mark compliance as verified.',
      href: '/admin/vendors',
    });
    return { success: true, fssaiDocUploadedAt: uploadedAt, fssaiDocType: doc.contentType };
  }

  async removeFssaiDocument(userId: string) {
    const { vendor } = await this.vendorFor(userId);
    if (vendor.fssaiDocKey) {
      await this.prisma.vendorProfile.update({
        where: { id: vendor.id },
        data: { fssaiDocKey: null, fssaiDocType: null, fssaiDocUploadedAt: null, complianceVerifiedAt: null },
      });
      await this.storage.delete('private', vendor.fssaiDocKey);
    }
    return { success: true };
  }
}
