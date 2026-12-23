import { randomUUID } from 'crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { detectDocument } from '../registrations/vendor-stalls.util';
import { StorageService } from '../storage/storage.service';
import { displayName } from '../users/users.service';
import type { CreateTourismReviewDto, UpdateTourismPartnerDetailsDto, VerifyTourismPartnerDto } from './dto/tourism.dto';
import {
  MAX_PARTNER_DOCS,
  MAX_PARTNER_DOC_BYTES,
  PARTNER_DOC_TYPES,
  REVIEW_WINDOW_DAYS,
  addDays,
  canReview,
  cleanAmenities,
  distanceFromStart,
  locationProblem,
  reviewerName,
  todayInIndia,
} from './tourism.rules';
import type { TourismActor } from './tourism.service';
import { partnerVerificationView, reviewManageView, reviewOwnView } from './tourism.views';

/**
 * The partner's own business details beyond the application form (map pin, amenities), "Get verified" documents
 * that staff check, and guest reviews (written by guests, answered by partners, moderated by staff).
 */
@Injectable()
export class TourismPartnerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private notifyUser(userId: string | null | undefined, title: string, message: string, href: string) {
    if (!userId || !this.notifications) return Promise.resolve();
    return this.notifications.notifyUser({ userId, category: 'APPROVAL', title, message, href }).then(() => undefined);
  }

  private notifyAdmins(title: string, message: string) {
    if (!this.notifications) return Promise.resolve();
    // Only verification requests notify staff from here, so they open the verification page.
    return this.notifications.notifyAdmins({ category: 'APPROVAL', title, message, href: '/admin/tourism/verification' }).then(() => undefined);
  }

  private async audit(actor: TourismActor, action: string, summary: string, targetId: string) {
    await this.prisma.auditLog.create({
      data: { actorEmail: actor.email, actorRole: actor.role, action, targetType: 'TOURISM', targetId, summary: summary.slice(0, 500) },
    });
  }

  private async partnerOf(userId: string) {
    const profile = await this.prisma.tourismProfile.findUnique({ where: { userId }, include: { documents: { orderBy: { uploadedAt: 'asc' } } } });
    if (!profile) throw new ForbiddenException('Only tourism partners can do this.');
    return profile;
  }

  // ================================================================ partner: details

  async getDetails(userId: string) {
    const p = await this.partnerOf(userId);
    return {
      id: p.id,
      businessName: p.businessName,
      status: p.status,
      amenities: p.amenities ?? [],
      latitude: p.latitude,
      longitude: p.longitude,
      distanceKm: distanceFromStart(p),
      verification: partnerVerificationView(p),
    };
  }

  async updateDetails(userId: string, dto: UpdateTourismPartnerDetailsDto) {
    const p = await this.partnerOf(userId);
    const data: { amenities?: string[]; latitude?: number | null; longitude?: number | null } = {};
    if (dto.amenities !== undefined) data.amenities = cleanAmenities(dto.amenities);
    if (dto.latitude !== undefined || dto.longitude !== undefined) {
      const lat = dto.latitude === undefined ? p.latitude : dto.latitude;
      const lng = dto.longitude === undefined ? p.longitude : dto.longitude;
      const problem = locationProblem(lat, lng);
      if (problem) throw new BadRequestException(problem);
      data.latitude = lat == null ? null : Math.round(lat * 1e6) / 1e6;
      data.longitude = lng == null ? null : Math.round(lng * 1e6) / 1e6;
    }
    await this.prisma.tourismProfile.update({ where: { id: p.id }, data });
    return this.getDetails(userId);
  }

  // ================================================================ partner: verification documents

  async uploadDocument(userId: string, docType: string | undefined, file: { buffer?: Buffer } | undefined) {
    if (!(PARTNER_DOC_TYPES as readonly string[]).includes(docType ?? '')) throw new BadRequestException('Choose which document this is.');
    if (!this.storage.privateConfigured) throw new ServiceUnavailableException('Document upload is not set up yet. Please try again later.');
    if (!file?.buffer || file.buffer.length === 0) throw new BadRequestException('Choose a file to upload.');
    if (file.buffer.length > MAX_PARTNER_DOC_BYTES) throw new BadRequestException('The file must be 5 MB or smaller.');
    const doc = detectDocument(file.buffer);
    if (!doc) throw new BadRequestException('Upload a PDF, JPEG or PNG file.');

    const p = await this.partnerOf(userId);
    if (p.documents.length >= MAX_PARTNER_DOCS) throw new BadRequestException(`You can keep at most ${MAX_PARTNER_DOCS} documents. Remove an old one first.`);
    const key = `tourism-docs/${p.id}/${docType!.toLowerCase()}-${randomUUID()}.${doc.ext}`;
    await this.storage.put('private', key, file.buffer, doc.contentType);
    try {
      // A new document means staff must look again: a verified partner goes back to "requested".
      await this.prisma.$transaction([
        this.prisma.tourismPartnerDocument.create({ data: { partnerId: p.id, docType: docType!, fileKey: key, contentType: doc.contentType } }),
        ...(p.verifiedAt ? [this.prisma.tourismProfile.update({ where: { id: p.id }, data: { verifiedAt: null, verificationRequestedAt: new Date() } })] : []),
      ]);
    } catch (e) {
      await this.storage.delete('private', key);
      throw e;
    }
    if (p.verifiedAt || p.verificationRequestedAt) {
      await this.notifyAdmins(`Verification document added: ${p.businessName}`, 'A tourism partner uploaded a new document. Check it in Tourism → Partner Verification.');
    }
    return this.getDetails(userId);
  }

  async removeDocument(userId: string, docId: string) {
    const p = await this.partnerOf(userId);
    const doc = p.documents.find((d) => d.id === docId);
    if (!doc) throw new NotFoundException('Document not found.');
    if (p.verifiedAt) throw new ConflictException('You are verified. Upload a newer document instead of removing this one, or contact the organisers.');
    await this.prisma.tourismPartnerDocument.delete({ where: { id: doc.id } });
    await this.storage.delete('private', doc.fileKey);
    return this.getDetails(userId);
  }

  /** The partner asks staff to verify the uploaded documents. */
  async requestVerification(userId: string) {
    const p = await this.partnerOf(userId);
    if (p.verifiedAt) throw new ConflictException('You are already verified.');
    if (!p.documents.length) throw new BadRequestException('Upload at least one document first (for example your GST certificate or trade licence).');
    if (p.verificationRequestedAt) return this.getDetails(userId);
    await this.prisma.tourismProfile.update({ where: { id: p.id }, data: { verificationRequestedAt: new Date() } });
    await this.notifyAdmins(
      `Verification requested: ${p.businessName}`,
      `${p.businessName} uploaded ${p.documents.length} document${p.documents.length === 1 ? '' : 's'} and asked to be verified${p.status === 'pending' ? ' (their application is still pending)' : ''}.`,
    );
    return this.getDetails(userId);
  }

  // ================================================================ staff: partners and verification

  async adminListPartners() {
    const rows = await this.prisma.tourismProfile.findMany({
      include: {
        documents: { orderBy: { uploadedAt: 'asc' } },
        user: { select: { firstName: true, lastName: true, email: true, phone: true, status: true } },
        _count: { select: { packages: true, bookings: true } },
      },
      orderBy: [{ verificationRequestedAt: { sort: 'desc', nulls: 'last' } }, { submittedAt: 'desc' }],
      take: 500,
    });
    return rows.map((p) => ({
      id: p.id,
      businessName: p.businessName,
      serviceType: p.serviceType,
      location: p.location,
      status: p.status,
      submittedAt: p.submittedAt.toISOString(),
      amenities: p.amenities ?? [],
      latitude: p.latitude,
      longitude: p.longitude,
      distanceKm: distanceFromStart(p),
      contactName: p.user ? displayName(p.user) : null,
      contactEmail: p.user?.email ?? null,
      contactPhone: p.user?.phone ?? null,
      accountSuspended: p.user?.status === 'SUSPENDED',
      packageCount: p._count.packages,
      bookingCount: p._count.bookings,
      verification: partnerVerificationView(p),
    }));
  }

  async adminVerify(actor: TourismActor, partnerId: string, dto: VerifyTourismPartnerDto) {
    const p = await this.prisma.tourismProfile.findUnique({ where: { id: partnerId }, include: { documents: true } });
    if (!p) throw new NotFoundException('Partner not found.');
    const note = dto.note?.trim() || null;
    if (dto.verified && !p.documents.length) throw new BadRequestException('This partner has not uploaded any documents yet.');
    if (!dto.verified && !note) throw new BadRequestException('Tell the partner what to fix (it is shown to them).');
    await this.prisma.tourismProfile.update({
      where: { id: partnerId },
      data: dto.verified
        ? { verifiedAt: new Date(), verificationRequestedAt: null, verificationNote: note }
        : { verifiedAt: null, verificationRequestedAt: null, verificationNote: note },
    });
    await this.audit(actor, dto.verified ? 'TOURISM_PARTNER_VERIFIED' : 'TOURISM_PARTNER_VERIFICATION_RETURNED', `${p.businessName}: ${dto.verified ? 'verified' : 'needs changes'}${note ? ` — ${note}` : ''}`, partnerId);
    await this.notifyUser(
      p.userId,
      dto.verified ? 'Your business is verified' : 'Verification needs changes',
      dto.verified ? 'The organisers checked your documents. Guests now see a "Verified" badge on your listings.' : note!,
      '/dashboard/tourism/profile',
    );
    return { success: true, state: dto.verified ? 'VERIFIED' : 'NEEDS_CHANGES' };
  }

  /** Streams one verification document from the private bucket to staff. */
  async adminDocument(partnerId: string, docId: string) {
    const doc = await this.prisma.tourismPartnerDocument.findFirst({ where: { id: docId, partnerId }, include: { partner: { select: { businessName: true } } } });
    if (!doc) throw new NotFoundException('Document not found.');
    if (!this.storage.privateConfigured) throw new ServiceUnavailableException('Document storage is not set up.');
    const file = await this.storage.get('private', doc.fileKey);
    if (!file) throw new NotFoundException('The file is missing from storage.');
    const ext = doc.fileKey.split('.').pop() ?? 'bin';
    const safeName = doc.partner.businessName.replace(/[^\w.-]+/g, '_').slice(0, 60) || 'partner';
    return { body: file.body, contentType: doc.contentType || file.contentType || 'application/octet-stream', filename: `${safeName}-${doc.docType.toLowerCase()}.${ext}` };
  }

  // ================================================================ reviews

  /** The guest rates a stay or tour that has happened. Sending again within the window changes the review. */
  async writeReview(userId: string, bookingId: string, dto: CreateTourismReviewDto) {
    const b = await this.prisma.tourismBooking.findFirst({ where: { id: bookingId, userId }, include: { review: true, partner: { select: { userId: true } } } });
    if (!b) throw new NotFoundException('Booking not found.');
    const today = todayInIndia();
    if (!canReview(b, today)) throw new BadRequestException('You can rate this once your stay or tour has taken place.');
    if (addDays(b.endDate, REVIEW_WINDOW_DAYS) < today) throw new BadRequestException(`Reviews can be written up to ${REVIEW_WINDOW_DAYS} days after the stay.`);
    if (!b.packageId && !b.partnerId) throw new BadRequestException('This offer is no longer listed, so it cannot be rated.');
    const comment = dto.comment?.trim() || null;
    if (b.review?.hidden) throw new ConflictException('The organisers removed this review, so it cannot be changed.');

    const review = b.review
      ? await this.prisma.tourismReview.update({ where: { id: b.review.id }, data: { rating: dto.rating, comment } })
      : await this.prisma.tourismReview.create({
          data: {
            bookingId: b.id,
            packageId: b.packageId,
            partnerId: b.partnerId,
            userId,
            authorName: reviewerName(b.guestName),
            rating: dto.rating,
            comment,
          },
        });
    if (!b.review) {
      await this.notifyUser(b.partner?.userId, `New ${dto.rating}★ review for "${b.packageTitle}"`, comment ? comment.slice(0, 200) : 'A guest rated their stay.', '/dashboard/tourism/reviews');
    }
    return reviewOwnView(review);
  }

  async partnerReviews(userId: string) {
    const p = await this.partnerOf(userId);
    const rows = await this.prisma.tourismReview.findMany({
      where: { partnerId: p.id },
      include: { booking: { select: { reference: true, packageTitle: true, partnerName: true, startDate: true } } },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    const visible = rows.filter((r) => !r.hidden);
    return {
      average: visible.length ? Math.round((visible.reduce((a, r) => a + r.rating, 0) / visible.length) * 10) / 10 : null,
      count: visible.length,
      reviews: rows.map(reviewManageView),
    };
  }

  async replyToReview(userId: string, reviewId: string, reply: string) {
    const p = await this.partnerOf(userId);
    const r = await this.prisma.tourismReview.findFirst({ where: { id: reviewId, partnerId: p.id } });
    if (!r) throw new NotFoundException('Review not found.');
    const text = reply.trim();
    const updated = await this.prisma.tourismReview.update({
      where: { id: r.id },
      data: text ? { partnerReply: text, partnerRepliedAt: new Date() } : { partnerReply: null, partnerRepliedAt: null },
    });
    if (text && !r.partnerReply) await this.notifyUser(r.userId, `${p.businessName} replied to your review`, text.slice(0, 200), '/trips');
    return reviewOwnView(updated);
  }

  async adminListReviews() {
    const rows = await this.prisma.tourismReview.findMany({
      include: { booking: { select: { reference: true, packageTitle: true, partnerName: true, startDate: true } } },
      orderBy: { createdAt: 'desc' },
      take: 1000,
    });
    return rows.map(reviewManageView);
  }

  async adminSetReviewHidden(actor: TourismActor, reviewId: string, hidden: boolean, reason?: string) {
    const r = await this.prisma.tourismReview.findUnique({ where: { id: reviewId }, include: { booking: { select: { reference: true } } } });
    if (!r) throw new NotFoundException('Review not found.');
    const why = reason?.trim() || null;
    if (hidden && (!why || why.length < 3)) throw new BadRequestException('Give a short reason (it is shown to the guest).');
    await this.prisma.tourismReview.update({ where: { id: r.id }, data: { hidden, hiddenReason: hidden ? why : null } });
    await this.audit(actor, hidden ? 'TOURISM_REVIEW_HIDDEN' : 'TOURISM_REVIEW_SHOWN', `${hidden ? 'Hid' : 'Restored'} review on ${r.booking?.reference ?? r.bookingId}${why ? `: ${why}` : ''}`, r.id);
    if (hidden) await this.notifyUser(r.userId, 'Your review was removed', why!, '/trips');
    return { success: true };
  }

  // ---------------------------------------------------------------- threaded replies, delete & reports

  async addReply(
    user: { id: string; role: string | null; firstName: string; lastName: string },
    reviewId: string,
    rawBody: string,
  ) {
    const body = rawBody?.trim() ?? '';
    if (body.length < 1 || body.length > 1000) throw new BadRequestException('Reply must be between 1 and 1000 characters.');
    const review = await this.prisma.tourismReview.findUnique({
      where: { id: reviewId },
      include: { partner: { select: { userId: true, businessName: true } }, booking: { select: { packageTitle: true } } },
    });
    if (!review || review.hidden) throw new NotFoundException('Review not found.');

    const isAdmin = user.role === 'SUPER_ADMIN';
    const isOwner = Boolean(review.partner?.userId && review.partner.userId === user.id);
    const authorRole = isAdmin ? 'ADMIN' : isOwner ? 'OWNER' : 'USER';
    const authorName = isAdmin
      ? `${user.firstName} ${user.lastName}`.trim() || 'Admin'
      : isOwner
        ? review.partner!.businessName
        : reviewerName(`${user.firstName} ${user.lastName}`.trim() || 'Guest');

    const [created] = await this.prisma.$queryRaw<
      Array<{ id: string; review_id: string; user_id: string | null; author_name: string; author_role: string; body: string; created_at: Date }>
    >`INSERT INTO tourism_review_replies (review_id, user_id, author_name, author_role, body)
      VALUES (${reviewId}::uuid, ${user.id}::uuid, ${authorName}, ${authorRole}, ${body})
      RETURNING id, review_id, user_id, author_name, author_role, body, created_at`;

    if (review.userId && review.userId !== user.id) {
      await this.notifyUser(
        review.userId,
        `${authorName} replied to your review`,
        body.slice(0, 200),
        review.packageId ? `/tourism/${review.packageId}` : '/dashboard/bookings',
      );
    }

    return {
      id: created.id,
      userId: created.user_id,
      authorName: created.author_name,
      authorRole: created.author_role,
      body: created.body,
      createdAt: created.created_at instanceof Date ? created.created_at.toISOString() : String(created.created_at),
    };
  }

  async deleteReview(user: { id: string; role: string | null; email?: string }, reviewId: string) {
    const r = await this.prisma.tourismReview.findUnique({ where: { id: reviewId }, select: { id: true, userId: true, packageId: true } });
    if (!r) throw new NotFoundException('Review not found.');
    const isAdmin = user.role === 'SUPER_ADMIN';
    const isAuthor = Boolean(r.userId && r.userId === user.id);
    if (!isAdmin && !isAuthor) {
      throw new ForbiddenException('Only the review author or an admin can delete this review. Owners can report it for admin review.');
    }
    await this.prisma.tourismReview.delete({ where: { id: reviewId } });
    if (isAdmin && !isAuthor) {
      await this.audit(
        { id: user.id, email: user.email ?? '', role: user.role ?? 'SUPER_ADMIN' },
        'TOURISM_REVIEW_DELETED',
        `Deleted tourism review ${reviewId}`,
        reviewId,
      );
    }
    return { success: true };
  }

  async updateReply(userId: string, replyId: string, rawBody: string) {
    const body = rawBody?.trim() ?? '';
    if (body.length < 1 || body.length > 1000) throw new BadRequestException('Reply must be between 1 and 1000 characters.');
    const rows = await this.prisma.$queryRaw<Array<{ id: string; user_id: string | null }>>`
      SELECT id, user_id FROM tourism_review_replies WHERE id = ${replyId}::uuid LIMIT 1
    `;
    const reply = rows[0];
    if (!reply) throw new NotFoundException('Reply not found.');
    if (!reply.user_id || reply.user_id !== userId) {
      throw new ForbiddenException('Only the reply author can edit this reply.');
    }
    const [updated] = await this.prisma.$queryRaw<
      Array<{ id: string; review_id: string; user_id: string | null; author_name: string; author_role: string; body: string; created_at: Date }>
    >`UPDATE tourism_review_replies
      SET body = ${body}, updated_at = NOW()
      WHERE id = ${replyId}::uuid
      RETURNING id, review_id, user_id, author_name, author_role, body, created_at`;
    return {
      id: updated.id,
      userId: updated.user_id,
      authorName: updated.author_name,
      authorRole: updated.author_role,
      body: updated.body,
      createdAt: updated.created_at instanceof Date ? updated.created_at.toISOString() : String(updated.created_at),
    };
  }

  async deleteReply(user: { id: string; role: string | null; email?: string }, replyId: string) {
    const rows = await this.prisma.$queryRaw<Array<{ id: string; user_id: string | null }>>`
      SELECT id, user_id FROM tourism_review_replies WHERE id = ${replyId}::uuid LIMIT 1
    `;
    const reply = rows[0];
    if (!reply) throw new NotFoundException('Reply not found.');
    const isAdmin = user.role === 'SUPER_ADMIN';
    const isAuthor = Boolean(reply.user_id && reply.user_id === user.id);
    if (!isAdmin && !isAuthor) {
      throw new ForbiddenException('Only the reply author or an admin can delete this reply. Owners can report it for admin review.');
    }
    await this.prisma.$executeRaw`DELETE FROM tourism_review_replies WHERE id = ${replyId}::uuid`;
    if (isAdmin && !isAuthor) {
      await this.audit(
        { id: user.id, email: user.email ?? '', role: user.role ?? 'SUPER_ADMIN' },
        'TOURISM_REPLY_DELETED',
        `Deleted tourism review reply ${replyId}`,
        replyId,
      );
    }
    return { success: true };
  }

  async reportReview(userId: string, reviewId: string, rawReason: string) {
    const reason = rawReason?.trim() ?? '';
    if (reason.length < 3 || reason.length > 500) throw new BadRequestException('Please give a short reason (3–500 characters).');
    const p = await this.partnerOf(userId);
    const r = await this.prisma.tourismReview.findFirst({ where: { id: reviewId, partnerId: p.id } });
    if (!r) throw new ForbiddenException('Only the package owner can report reviews on their listings.');
    await this.prisma.$executeRaw`
      INSERT INTO tourism_review_reports (review_id, reporter_id, reason, status)
      VALUES (${reviewId}::uuid, ${userId}::uuid, ${reason}, 'OPEN')
    `;
    return { success: true };
  }

  async reportReply(userId: string, replyId: string, rawReason: string) {
    const reason = rawReason?.trim() ?? '';
    if (reason.length < 3 || reason.length > 500) throw new BadRequestException('Please give a short reason (3–500 characters).');
    const p = await this.partnerOf(userId);
    const rows = await this.prisma.$queryRaw<Array<{ id: string; review_id: string; partner_id: string | null }>>`
      SELECT rr.id, rr.review_id, tr.partner_id
      FROM tourism_review_replies rr
      JOIN tourism_reviews tr ON tr.id = rr.review_id
      WHERE rr.id = ${replyId}::uuid
      LIMIT 1
    `;
    if (!rows[0] || rows[0].partner_id !== p.id) {
      throw new ForbiddenException('Only the package owner can report replies on their listings.');
    }
    await this.prisma.$executeRaw`
      INSERT INTO tourism_review_reports (review_id, reply_id, reporter_id, reason, status)
      VALUES (${rows[0].review_id}::uuid, ${replyId}::uuid, ${userId}::uuid, ${reason}, 'OPEN')
    `;
    return { success: true };
  }

  async adminListReports() {
    const rows = await this.prisma.$queryRaw<
      Array<{
        id: string;
        review_id: string | null;
        reply_id: string | null;
        reason: string;
        status: string;
        created_at: Date;
        reporter_name: string;
        review_comment: string | null;
        review_author: string | null;
        reply_body: string | null;
        reply_author: string | null;
        package_id: string | null;
      }>
    >`
      SELECT
        rp.id, rp.review_id, rp.reply_id, rp.reason, rp.status, rp.created_at,
        COALESCE(tp.business_name, CONCAT(u.first_name, ' ', u.last_name)) AS reporter_name,
        tr.comment AS review_comment,
        tr.author_name AS review_author,
        rr.body AS reply_body,
        rr.author_name AS reply_author,
        tr.package_id
      FROM tourism_review_reports rp
      JOIN users u ON u.id = rp.reporter_id
      LEFT JOIN tourism_profiles tp ON tp.user_id = rp.reporter_id
      LEFT JOIN tourism_reviews tr ON tr.id = rp.review_id
      LEFT JOIN tourism_review_replies rr ON rr.id = rp.reply_id
      ORDER BY CASE WHEN rp.status = 'OPEN' THEN 0 ELSE 1 END, rp.created_at DESC
      LIMIT 200
    `;
    return rows.map((r) => ({
      id: r.id,
      reviewId: r.review_id,
      replyId: r.reply_id,
      reason: r.reason,
      status: r.status,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      reporterName: r.reporter_name,
      reviewComment: r.review_comment,
      reviewAuthor: r.review_author,
      replyBody: r.reply_body,
      replyAuthor: r.reply_author,
      packageId: r.package_id,
    }));
  }

  async adminResolveReport(actor: TourismActor, reportId: string, status: 'RESOLVED' | 'DISMISSED') {
    await this.prisma.$executeRaw`UPDATE tourism_review_reports SET status = ${status} WHERE id = ${reportId}::uuid`;
    await this.audit(actor, 'TOURISM_REPORT_UPDATED', `Marked review report ${reportId} as ${status}`, reportId);
    return { success: true };
  }
}
