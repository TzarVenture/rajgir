import { Prisma } from '@prisma/client';
import { STALL_ORDER_STATUS } from '../../common/constants/vendors';

/** The vendor-profile copy of a stall's details (the ExpoStall row is the source of truth). */
export function stallMirror(stall: { stallNumber: string; expoZone: string; moveInSlot: string | null; stallSize: string }, at = new Date()) {
  return {
    stallNumber: stall.stallNumber,
    expoZone: stall.expoZone,
    moveInSlot: stall.moveInSlot,
    stallSize: stall.stallSize,
    allocatedAt: at,
    status: 'stall_allocated',
  };
}

export const CLEARED_STALL_MIRROR = { stallNumber: null, expoZone: null, moveInSlot: null, allocatedAt: null } as const;

/**
 * Takes a vendor's stall(s) back (reject, account delete, admin "unassign"): the stalls become AVAILABLE again and,
 * when refundReason is given, every PAID order of that vendor is flagged REFUND_DUE so finance sees it.
 * Must run inside the caller's transaction.
 */
export async function releaseVendorStall(
  tx: Prisma.TransactionClient,
  vendorId: string,
  options: { refundReason?: string; nextVendorStatus?: string; stallId?: string } = {},
): Promise<{ stallNumber: string | null; refundsFlagged: number }> {
  const stalls = await tx.expoStall.findMany({
    where: { vendorId, ...(options.stallId ? { id: options.stallId } : {}) },
    select: { id: true, stallNumber: true },
  });
  for (const s of stalls) {
    await tx.expoStall.update({
      where: { id: s.id },
      data: { status: 'AVAILABLE', vendorId: null, allocatedAt: null, heldByVendorId: null, heldUntil: null, holdKind: null },
    });
  }
  const remaining = await tx.expoStall.findFirst({ where: { vendorId }, orderBy: { allocatedAt: 'desc' } });
  if (remaining) {
    await tx.vendorProfile.updateMany({
      where: { id: vendorId },
      data: stallMirror(remaining, remaining.allocatedAt ?? new Date()),
    });
  } else {
    await tx.vendorProfile.updateMany({
      where: { id: vendorId },
      data: { ...CLEARED_STALL_MIRROR, ...(options.nextVendorStatus ? { status: options.nextVendorStatus } : {}) },
    });
  }

  let refundsFlagged = 0;
  if (options.refundReason) {
    const res = await tx.vendorStallOrder.updateMany({
      where: {
        vendorId,
        status: STALL_ORDER_STATUS.PAID,
        ...(options.stallId ? { stallId: options.stallId } : {}),
      },
      data: { status: STALL_ORDER_STATUS.REFUND_DUE, failureReason: options.refundReason.slice(0, 300) },
    });
    refundsFlagged = res.count;
  }
  return { stallNumber: stalls.map((s) => s.stallNumber).join(', ') || null, refundsFlagged };
}

/** Detects the certificate's real type from its bytes (PDF, JPEG or PNG only). */
export function detectDocument(buf: Buffer): { ext: 'pdf' | 'jpg' | 'png'; contentType: string } | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') return { ext: 'pdf', contentType: 'application/pdf' };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', contentType: 'image/jpeg' };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: 'png', contentType: 'image/png' };
  }
  return null;
}
