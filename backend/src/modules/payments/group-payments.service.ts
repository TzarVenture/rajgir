import { randomBytes } from 'crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { BibsService } from '../bibs/bibs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PAYMENT_CONFIRMED, gstShareOfInclusive } from '../../common/constants/payments';
import { ageOnRaceDay } from '../../common/constants/event';
import { reserveCategoryPlaces } from '../runners/race-capacity';
import { registrationClosedMessage } from '../runners/registration-window';
import { IDENTITY_SELECT, displayName } from '../users/users.service';
import { PaymentGateway } from './payment.gateway';
import { VerifyPaymentDto } from './dto/payments.dto';

const GROUP_ROLES: Role[] = [Role.TEAM_CAPTAIN, Role.SCHOOL_COORDINATOR, Role.CORPORATE_MANAGER];
const STALE_ORDER_MINUTES = 30;

export interface GroupOrderResponse {
  orderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  runnerCount: number;
  receipt: string;
  prefill: { name: string; email: string; contact: string };
}

@Injectable()
export class GroupPaymentsService {
  private readonly logger = new Logger(GroupPaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: PaymentGateway,
    private readonly notifications: NotificationsService,
    @Optional() private readonly bibs?: BibsService,
  ) {}

  private assertConfigured() {
    if (!this.gateway.isConfigured()) throw new ServiceUnavailableException('Payments are not available right now.');
  }

  private async resolveOrg(orgUserId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: orgUserId },
      select: {
        ...IDENTITY_SELECT,
        role: true,
        teamProfile: { select: { teamName: true } },
        schoolProfile: { select: { schoolName: true } },
        corporateProfile: { select: { companyName: true } },
      },
    });
    if (!user || !GROUP_ROLES.includes(user.role)) {
      throw new ForbiddenException('Only team, school, or corporate accounts can make bulk runner payments.');
    }
    const orgName =
      user.teamProfile?.teamName ||
      user.schoolProfile?.schoolName ||
      user.corporateProfile?.companyName ||
      displayName(user);
    return { user, orgName };
  }

  private async freeRegNumber(tx: Prisma.TransactionClient, distance: string, used: Set<string>) {
    const code = distance.replace(/\s+/g, '').replace(/KM/i, 'K').toUpperCase();
    for (let i = 0; i < 20; i++) {
      const candidate = `RJG-2027-${code}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      if (used.has(candidate)) continue;
      const hit = await tx.runnerRegistration.findUnique({ where: { registrationNumber: candidate }, select: { id: true } });
      if (!hit) {
        used.add(candidate);
        return candidate;
      }
    }
    const fallback = `RJG-2027-${code}-${randomBytes(3).toString('hex').toUpperCase()}`;
    used.add(fallback);
    return fallback;
  }

  /** Marks abandoned CREATED group orders older than 30 minutes as EXPIRED so runners are never locked forever. */
  async expireStaleOrders(orgUserId?: string) {
    const cutoff = new Date(Date.now() - STALE_ORDER_MINUTES * 60_000);
    await this.prisma.groupPaymentOrder.updateMany({
      where: {
        status: 'CREATED',
        createdAt: { lt: cutoff },
        ...(orgUserId ? { orgUserId } : {}),
      },
      data: {
        status: 'EXPIRED',
        failureReason: `Payment checkout expired after ${STALE_ORDER_MINUTES} minutes without completion.`,
      },
    });
  }

  async cancelOrder(orgUserId: string, orderId: string) {
    await this.resolveOrg(orgUserId);
    await this.expireStaleOrders(orgUserId);
    const updated = await this.prisma.groupPaymentOrder.updateMany({
      where: { id: orderId, orgUserId, status: 'CREATED' },
      data: { status: 'CANCELLED', failureReason: 'Cancelled by organiser.' },
    });
    if (updated.count === 0) {
      throw new NotFoundException('No open payment order found to cancel (it may already be paid, expired, or cancelled).');
    }
    return { status: 'CANCELLED' as const };
  }

  async listMyOrders(orgUserId: string) {
    await this.resolveOrg(orgUserId);
    await this.expireStaleOrders(orgUserId);
    const rows = await this.prisma.groupPaymentOrder.findMany({
      where: { orgUserId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => ({
      id: r.id,
      receipt: r.receipt,
      providerOrderId: r.providerOrderId,
      providerPaymentId: r.providerPaymentId,
      runnerCount: r.runnerCount,
      amountInr: Math.round(r.amountPaise / 100),
      currency: r.currency,
      status: r.status,
      method: r.method,
      failureReason: r.failureReason,
      paidAt: r.paidAt ? r.paidAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async createOrder(
    orgUserId: string,
    registrationIds: string[] = [],
    draftUserIds: string[] = [],
    raceCategoryId?: string,
  ): Promise<GroupOrderResponse> {
    this.assertConfigured();
    await this.expireStaleOrders(orgUserId);
    const { user, orgName } = await this.resolveOrg(orgUserId);
    const uniqueRegIds = Array.from(new Set(registrationIds.filter(Boolean)));
    const uniqueDraftIds = Array.from(new Set(draftUserIds.filter(Boolean)));
    if (uniqueRegIds.length === 0 && uniqueDraftIds.length === 0) {
      throw new BadRequestException('Select at least one runner to register or pay for.');
    }

    let totalInr = 0;
    let draftCount = 0;
    let regCount = 0;

    if (uniqueDraftIds.length > 0) {
      if (!raceCategoryId) {
        throw new BadRequestException('Choose a race category for the selected runners.');
      }
      const cat = await this.prisma.eventCategoryConfig.findUnique({ where: { id: raceCategoryId } });
      if (!cat || !cat.isActive) throw new BadRequestException('Selected race category is not available.');
      const closed = registrationClosedMessage(cat.distance, cat);
      if (closed) throw new BadRequestException(closed);

      const drafts = await this.prisma.runnerDraft.findMany({
        where: {
          userId: { in: uniqueDraftIds },
          user: { registeredByUserId: orgUserId, runnerRegistrations: { none: {} } },
        },
        include: { user: { select: { firstName: true, lastName: true } } },
      });
      if (drafts.length !== uniqueDraftIds.length) {
        throw new BadRequestException('One or more selected runners are already registered or do not belong to your roster.');
      }
      // Pre-check remaining free places before opening Razorpay Checkout so managers are never
      // sent to pay for a race that is already full or cannot fit the selected group.
      const usedPlaces = await this.prisma.runnerRegistration.count({ where: { raceCategoryId: cat.id } });
      const freePlaces = Math.max(0, cat.capacity - usedPlaces);
      if (drafts.length > freePlaces) {
        throw new ConflictException(
          freePlaces === 0
            ? `${cat.distance} is currently full. Choose another open race category.`
            : `Only ${freePlaces} place${freePlaces === 1 ? '' : 's'} left in ${cat.distance}, but ${drafts.length} runners were selected.`,
        );
      }
      for (const d of drafts) {
        const age = ageOnRaceDay(d.dateOfBirth);
        if (age < cat.minAge) {
          throw new BadRequestException(
            `${displayName(d.user)} must be at least ${cat.minAge} years old on race day for ${cat.distance}.`,
          );
        }
      }
      totalInr += drafts.length * cat.fee;
      draftCount = drafts.length;
    }

    if (uniqueRegIds.length > 0) {
      const regs = await this.prisma.runnerRegistration.findMany({
        where: {
          id: { in: uniqueRegIds },
          paymentStatus: 'PENDING',
          user: { registeredByUserId: orgUserId },
        },
        include: { raceCategory: { select: { id: true, fee: true, distance: true } } },
      });
      if (regs.length !== uniqueRegIds.length) {
        throw new BadRequestException('One or more selected runners are already paid or do not belong to your roster.');
      }
      totalInr += regs.reduce((sum, r) => sum + (r.netAmount || r.raceCategory?.fee || 0), 0);
      regCount = regs.length;
    }

    const runnerCount = draftCount + regCount;
    if (totalInr < 1) throw new BadRequestException('Total payable amount must be at least ₹1.');
    const amountPaise = Math.round(totalInr * 100);
    const receipt = `GRP-${randomBytes(5).toString('hex')}`.toUpperCase();

    // Atomically lock the organisation row while checking for open orders and reserving this order.
    const existingOpen = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${orgUserId}::uuid FOR UPDATE`;
      return tx.groupPaymentOrder.findFirst({
        where: {
          orgUserId,
          status: 'CREATED',
          OR: [
            ...(uniqueDraftIds.length > 0 ? [{ draftUserIds: { hasSome: uniqueDraftIds } }] : []),
            ...(uniqueRegIds.length > 0 ? [{ registrationIds: { hasSome: uniqueRegIds } }] : []),
          ],
        },
        select: { receipt: true },
      });
    });
    if (existingOpen) {
      throw new ConflictException(
        `A payment order (${existingOpen.receipt}) is already open for one or more selected runners. Complete, cancel, or wait 30 minutes for it to expire before starting another.`,
      );
    }

    const order = await this.gateway.createOrder({
      amountPaise,
      receipt,
      notes: { orgUserId, runnerCount: String(runnerCount), orgName: orgName.slice(0, 60) },
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${orgUserId}::uuid FOR UPDATE`;
      const raceHit = await tx.groupPaymentOrder.findFirst({
        where: {
          orgUserId,
          status: 'CREATED',
          OR: [
            ...(uniqueDraftIds.length > 0 ? [{ draftUserIds: { hasSome: uniqueDraftIds } }] : []),
            ...(uniqueRegIds.length > 0 ? [{ registrationIds: { hasSome: uniqueRegIds } }] : []),
          ],
        },
        select: { receipt: true },
      });
      if (raceHit) {
        throw new ConflictException(
          `A payment order (${raceHit.receipt}) is already open for one or more selected runners. Complete, cancel, or wait 30 minutes for it to expire before starting another.`,
        );
      }
      await tx.groupPaymentOrder.create({
        data: {
          orgUserId,
          orgName: orgName.slice(0, 160),
          orgRole: user.role,
          raceCategoryId: uniqueDraftIds.length > 0 ? (raceCategoryId ?? null) : null,
          registrationIds: uniqueRegIds,
          draftUserIds: uniqueDraftIds,
          runnerCount,
          amountPaise,
          currency: order.currency,
          providerOrderId: order.id,
          receipt: order.receipt,
        },
      });
    });

    return {
      orderId: order.id,
      amountPaise,
      currency: order.currency,
      keyId: this.gateway.keyId(),
      runnerCount,
      receipt: order.receipt,
      prefill: { name: displayName(user), email: user.email, contact: user.phone ?? '' },
    };
  }

  async verify(orgUserId: string, dto: VerifyPaymentDto) {
    this.assertConfigured();
    const order = await this.prisma.groupPaymentOrder.findUnique({ where: { providerOrderId: dto.razorpay_order_id } });
    if (!order || order.orgUserId !== orgUserId) throw new NotFoundException('Group payment order not found.');

    if (!this.gateway.verifyPaymentSignature(dto.razorpay_order_id, dto.razorpay_payment_id, dto.razorpay_signature)) {
      this.logger.warn(`Group payment signature mismatch for order ${dto.razorpay_order_id}`);
      throw new BadRequestException('Could not verify payment signature. If money was deducted it will confirm automatically.');
    }

    const res = await this.markPaid(dto.razorpay_order_id, dto.razorpay_payment_id, null);
    return {
      status: res.status,
      confirmedCount: res.confirmedCount,
      bibsAssigned: res.bibsAssigned,
      ...(res.reason ? { reason: res.reason } : {}),
    };
  }

  async markPaid(
    providerOrderId: string,
    providerPaymentId: string,
    method: string | null,
  ): Promise<{ status: 'CONFIRMED' | 'REFUND_DUE'; confirmedCount: number; bibsAssigned: number; reason?: string }> {
    const existingOrder = await this.prisma.groupPaymentOrder.findUnique({ where: { providerOrderId } });
    if (!existingOrder) return { status: 'CONFIRMED', confirmedCount: 0, bibsAssigned: 0 };

    const feeInr = Math.round(existingOrder.amountPaise / 100);
    let outcome:
      | { kind: 'already' }
      | { kind: 'paid'; order: typeof existingOrder; confirmedCount: number; allRegIds: string[] }
      | { kind: 'refund_due'; order: typeof existingOrder; reason: string };

    try {
      outcome = await this.prisma.$transaction(async (tx) => {
        const order = await tx.groupPaymentOrder.findUnique({ where: { providerOrderId } });
        if (!order) return { kind: 'already' as const };

        const now = new Date();
        const moved = await tx.groupPaymentOrder.updateMany({
          where: { id: order.id, status: 'CREATED' },
          data: { status: 'PAID', providerPaymentId, method, paidAt: now },
        });
        if (moved.count === 0) {
          if (order.providerPaymentId && order.providerPaymentId !== providerPaymentId) {
            this.logger.warn(`Second payment ${providerPaymentId} arrived for already-paid group order ${providerOrderId}; recording REFUND_DUE.`);
            const dupExists = await tx.paymentTransaction.findFirst({
              where: { referenceCode: providerPaymentId.slice(0, 80) },
              select: { id: true },
            });
            if (!dupExists) {
              await tx.paymentTransaction.create({
                data: {
                  registrationNumber: order.receipt.slice(0, 64),
                  payerName: order.orgName.slice(0, 120),
                  payerEmail: '',
                  distance: 'GROUP BULK',
                  amount: feeInr,
                  gstAmount: gstShareOfInclusive(feeInr),
                  method: (method ?? 'RAZORPAY').toUpperCase().slice(0, 32),
                  referenceCode: providerPaymentId.slice(0, 80),
                  status: 'REFUND_DUE',
                  notes: `DUPLICATE PAYMENT — second payment for already-paid group order ${providerOrderId} (original ${order.providerPaymentId}). Refund required.`.slice(0, 300),
                },
              });
              await this.notifications.notifyAdmins({
                category: 'PAYMENT',
                title: `Duplicate group payment refund due (${order.receipt})`,
                message: `Second payment of ₹${feeInr.toLocaleString('en-IN')} arrived for already-paid group order ${providerOrderId}. Refund ${providerPaymentId}.`,
                href: '/admin/payments',
              });
            }
          }
          return { kind: 'already' as const };
        }

        const confirmedRegIds: string[] = [];
        let confirmedCount = 0;

        // 1. Convert draft runners (no race selected yet) into CONFIRMED RunnerRegistrations.
        if (order.draftUserIds.length > 0) {
          if (!order.raceCategoryId) {
            throw new Error('Order is missing race category for draft runners.');
          }
          const cat = await tx.eventCategoryConfig.findUnique({ where: { id: order.raceCategoryId } });
          if (!cat || !cat.isActive) {
            throw new Error('Selected race category is no longer active.');
          }
          const drafts = await tx.runnerDraft.findMany({ where: { userId: { in: order.draftUserIds } } });
          if (drafts.length !== order.draftUserIds.length) {
            throw new Error(`Only ${drafts.length} of ${order.draftUserIds.length} selected draft runners were still available.`);
          }
          const existingRegs = await tx.runnerRegistration.count({ where: { userId: { in: order.draftUserIds } } });
          if (existingRegs > 0) {
            throw new Error('One or more selected runners were already registered before this payment settled.');
          }
          await reserveCategoryPlaces(tx, cat.id, drafts.length);
          // Use the fee locked at order creation (not live cat.fee) so mid-checkout price edits never drift.
          const lockedFee =
            order.registrationIds.length === 0 && order.runnerCount > 0
              ? Math.round(order.amountPaise / 100 / order.runnerCount)
              : cat.fee;
          const usedNumbers = new Set<string>();
          for (const d of drafts) {
            const reg = await tx.runnerRegistration.create({
              data: {
                userId: d.userId,
                registrationNumber: await this.freeRegNumber(tx, cat.distance, usedNumbers),
                raceCategoryId: cat.id,
                baseFee: lockedFee,
                dateOfBirth: d.dateOfBirth,
                ageOnRaceDay: ageOnRaceDay(d.dateOfBirth),
                gender: d.gender,
                bibName: d.bibName,
                bloodGroup: d.bloodGroup,
                tshirtSize: d.tshirtSize,
                emergencyName: d.emergencyName,
                emergencyRelation: d.emergencyRelation,
                emergencyPhone: d.emergencyPhone,
                medicalNotes: d.medicalNotes,
                city: d.city,
                state: d.state,
                pincode: d.pincode,
                country: d.country ?? 'India',
                runningClub: d.runningClub ?? order.orgName,
                selectedAddons: [],
                grossAmount: lockedFee,
                discountAmount: 0,
                netAmount: lockedFee,
                waiverAgreed: d.waiverAgreed,
                paymentStatus: PAYMENT_CONFIRMED,
              },
            });
            await tx.runnerDraft.delete({ where: { id: d.id } });
            confirmedRegIds.push(reg.id);
            confirmedCount += 1;
          }
        }

        // 2. Confirm any existing legacy PENDING registrations.
        if (order.registrationIds.length > 0) {
          const updated = await tx.runnerRegistration.updateMany({
            where: { id: { in: order.registrationIds }, paymentStatus: 'PENDING' },
            data: { paymentStatus: PAYMENT_CONFIRMED },
          });
          if (updated.count !== order.registrationIds.length) {
            throw new Error(`Only ${updated.count} of ${order.registrationIds.length} pending registrations could be confirmed.`);
          }
          confirmedRegIds.push(...order.registrationIds);
          confirmedCount += updated.count;
        }

        if (confirmedCount !== order.runnerCount) {
          throw new Error(`Expected to confirm ${order.runnerCount} runner(s), fulfilled ${confirmedCount}.`);
        }

        await tx.paymentTransaction.create({
          data: {
            registrationNumber: order.receipt.slice(0, 64),
            payerName: order.orgName.slice(0, 120),
            payerEmail: '',
            distance: 'GROUP BULK',
            amount: feeInr,
            gstAmount: gstShareOfInclusive(feeInr),
            method: (method ?? 'RAZORPAY').toUpperCase().slice(0, 32),
            referenceCode: providerPaymentId.slice(0, 80),
            status: 'CAPTURED',
            notes: `${order.orgName} paid for ${order.runnerCount} runner(s) (${providerOrderId})`.slice(0, 300),
          },
        });

        return { kind: 'paid' as const, order, confirmedCount, allRegIds: Array.from(new Set(confirmedRegIds)) };
      });
    } catch (err) {
      const reason = ((err as Error)?.message || 'Could not fulfill group runners after payment capture.').slice(0, 300);
      this.logger.error(`Group payment ${providerOrderId} (${providerPaymentId}) marked REFUND_DUE: ${reason}`);
      const marked = await this.prisma.groupPaymentOrder.updateMany({
        where: { id: existingOrder.id, status: 'CREATED' },
        data: { status: 'REFUND_DUE', providerPaymentId, method, failureReason: reason, paidAt: new Date() },
      });
      if (marked.count > 0) {
        await this.prisma.paymentTransaction.create({
          data: {
            registrationNumber: existingOrder.receipt.slice(0, 64),
            payerName: existingOrder.orgName.slice(0, 120),
            payerEmail: '',
            distance: 'GROUP BULK',
            amount: feeInr,
            gstAmount: gstShareOfInclusive(feeInr),
            method: (method ?? 'RAZORPAY').toUpperCase().slice(0, 32),
            referenceCode: providerPaymentId.slice(0, 80),
            status: 'REFUND_DUE',
            notes: `REFUND DUE — ${reason}`.slice(0, 300),
          },
        });
      }
      outcome = { kind: 'refund_due', order: existingOrder, reason };
    }

    if (outcome.kind === 'already') {
      return {
        status: existingOrder.status === 'REFUND_DUE' ? ('REFUND_DUE' as const) : ('CONFIRMED' as const),
        confirmedCount: existingOrder.status === 'REFUND_DUE' ? 0 : existingOrder.runnerCount,
        bibsAssigned: 0,
        ...(existingOrder.failureReason ? { reason: existingOrder.failureReason } : {}),
      };
    }

    if (outcome.kind === 'refund_due') {
      await Promise.all([
        this.notifications.notifyUser({
          userId: outcome.order.orgUserId,
          category: 'PAYMENT',
          title: `Refund due for bulk payment (${outcome.order.receipt})`,
          message: `Your payment of ₹${feeInr.toLocaleString('en-IN')} was received, but entries could not be completed: ${outcome.reason} Our team has been alerted for a full refund.`,
          href: '/dashboard/payments',
        }),
        this.notifications.notifyAdmins({
          category: 'PAYMENT',
          title: `Group bulk refund due (${outcome.order.receipt})`,
          message: `${outcome.order.orgName} paid ₹${feeInr.toLocaleString('en-IN')} (${providerPaymentId}), but fulfillment failed: ${outcome.reason}`,
          href: '/admin/payments',
        }),
      ]);
      return { status: 'REFUND_DUE' as const, confirmedCount: 0, bibsAssigned: 0, reason: outcome.reason };
    }

    // Assign numeric bibs ONLY NOW after payment is confirmed.
    let bibsAssigned = 0;
    if (this.bibs) {
      for (const regId of outcome.allRegIds) {
        try {
          const bib = await this.prisma.$transaction((tx) =>
            this.bibs!.autoAssignForRegistration(tx, regId, { note: 'Auto-assigned on group bulk payment confirmation' }),
          );
          if (bib?.bibNumber) bibsAssigned += 1;
        } catch (err) {
          this.logger.error(`Bib assignment failed for reg ${regId}: ${(err as Error).message}`);
        }
      }
    }

    const runnerRows = await this.prisma.runnerRegistration.findMany({
      where: { id: { in: outcome.allRegIds } },
      select: { userId: true, registrationNumber: true, bibNumber: true },
    });

    await Promise.all([
      this.notifications.notifyUser({
        userId: outcome.order.orgUserId,
        category: 'PAYMENT',
        title: `Bulk payment confirmed (${outcome.order.runnerCount} runners)`,
        message: `₹${feeInr.toLocaleString('en-IN')} received. ${bibsAssigned} bib number(s) issued.`,
        href: '/dashboard/payments',
      }),
      ...runnerRows.map((r) =>
        this.notifications.notifyUser({
          userId: r.userId,
          category: 'PAYMENT',
          title: 'Your marathon entry is confirmed',
          message: `Payment was completed by ${outcome.order.orgName}.${r.bibNumber ? ` Your bib number is ${r.bibNumber}.` : ''}`,
          href: '/dashboard/runner/bib',
        }),
      ),
    ]);

    return { status: 'CONFIRMED' as const, confirmedCount: outcome.confirmedCount, bibsAssigned };
  }
}
