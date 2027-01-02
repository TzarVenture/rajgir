import { randomUUID } from 'crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { detectDocument } from '../registrations/vendor-stalls.util';
import { StorageService } from '../storage/storage.service';
import { displayName } from '../users/users.service';
import type {
  CreateTourismPackageReportDto,
  CreateTourismReviewDto,
  ResolveTourismPackageReportDto,
  UpdateTourismPackageReportDto,
  UpdateTourismPartnerDetailsDto,
  VerifyTourismPartnerDto,
} from './dto/tourism.dto';
import {
  MAX_PARTNER_DOCS,
  MAX_PARTNER_DOC_BYTES,
  PARTNER_DOC_TYPES,
  PACKAGE_REPORT_CATEGORIES,
  REVIEW_REPLIES_PER_REVIEW,
  REVIEW_REPLY_DUPLICATE_MS,
  REVIEW_REPLY_MAX,
  REVIEW_WINDOW_DAYS,
  type PackageReportAction,
  type PackageReportCategory,
  type ReportAction,
  addDays,
  canReview,
  cleanAmenities,
  distanceFromStart,
  locationProblem,
  reviewerName,
  todayInIndia,
} from './tourism.rules';
import type { TourismActor } from './tourism.service';
import { partnerVerificationView, reviewManageView, reviewOwnView, reviewReplyView } from './tourism.views';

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
  //
  // One conversation per review: the guest writes the review (after the stay); under it the host, staff and other
  // signed-in members can reply. Authors edit or delete their own words; the host cannot delete a guest's words but
  // anyone can report them; staff hide or delete, and every report keeps a copy of what was reported.

  /** Where a review lives on the website (package page, or the partner page when the package is gone). */
  private reviewHref(r: { id: string; packageId: string | null; partnerId: string | null }) {
    if (r.packageId) return `/tourism/${r.packageId}#review-${r.id}`;
    if (r.partnerId) return `/tourism/hotel/${r.partnerId}#review-${r.id}`;
    return '/trips';
  }

  private replyAuthor(
    user: ReviewUser,
    partner: { userId: string; businessName: string } | null,
  ): { authorRole: 'ADMIN' | 'OWNER' | 'USER'; authorName: string } {
    const full = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();
    if (user.role === 'SUPER_ADMIN') return { authorRole: 'ADMIN', authorName: 'Rajgir Marathon team' };
    if (partner && partner.userId === user.id) return { authorRole: 'OWNER', authorName: partner.businessName.slice(0, 80) };
    return { authorRole: 'USER', authorName: reviewerName(full || 'Guest') };
  }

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

  /** The partner's reviews (hidden ones too, so they see what staff removed), each with its conversation. */
  async partnerReviews(userId: string) {
    const p = await this.partnerOf(userId);
    const rows = await this.prisma.tourismReview.findMany({
      where: { partnerId: p.id },
      include: {
        booking: { select: { reference: true, packageTitle: true, partnerName: true, startDate: true } },
        replies: { orderBy: { createdAt: 'asc' } },
      },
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

  /**
   * Adds a message under a review. The badge comes from who is writing: staff → Admin, the listing's partner → Host,
   * anyone else signed in → their first name and initial. Posting the same text twice in a row returns the first one.
   */
  async addReply(user: ReviewUser, reviewId: string, rawBody: string) {
    const body = (rawBody ?? '').trim();
    if (body.length < 1 || body.length > REVIEW_REPLY_MAX) throw new BadRequestException(`Write a reply of 1 to ${REVIEW_REPLY_MAX} characters.`);
    const review = await this.prisma.tourismReview.findUnique({
      where: { id: reviewId },
      include: { partner: { select: { userId: true, businessName: true } }, booking: { select: { packageTitle: true } }, _count: { select: { replies: true } } },
    });
    if (!review || review.hidden) throw new NotFoundException('This review is no longer available.');
    if (review._count.replies >= REVIEW_REPLIES_PER_REVIEW) throw new ConflictException('This conversation is closed because it is very long. Contact the organisers if something is wrong.');

    const last = await this.prisma.tourismReviewReply.findFirst({ where: { reviewId, userId: user.id }, orderBy: { createdAt: 'desc' } });
    if (last && last.body === body && Date.now() - last.createdAt.getTime() < REVIEW_REPLY_DUPLICATE_MS) return reviewReplyView(last);

    const { authorRole, authorName } = this.replyAuthor(user, review.partner);
    const created = await this.prisma.tourismReviewReply.create({ data: { reviewId, userId: user.id, authorName, authorRole, body } });

    const snippet = body.slice(0, 200);
    const where = review.booking?.packageTitle ? ` on "${review.booking.packageTitle}"` : '';
    // The guest who wrote the review hears about every reply that is not their own.
    if (review.userId && review.userId !== user.id) {
      await this.notifyUser(review.userId, `${authorName} replied to your review${where}`, snippet, this.reviewHref(review));
    }
    // The host hears about replies from guests and staff on their listings.
    if (review.partner?.userId && review.partner.userId !== user.id && review.partner.userId !== review.userId) {
      await this.notifyUser(review.partner.userId, `New reply on a review${where}`, `${authorName}: ${snippet}`, '/dashboard/tourism/reviews');
    }
    return reviewReplyView(created);
  }

  /** The author changes their own reply (shown as "edited"). */
  async updateReply(userId: string, replyId: string, rawBody: string) {
    const body = (rawBody ?? '').trim();
    if (body.length < 1 || body.length > REVIEW_REPLY_MAX) throw new BadRequestException(`Write a reply of 1 to ${REVIEW_REPLY_MAX} characters.`);
    const reply = await this.prisma.tourismReviewReply.findUnique({ where: { id: replyId }, include: { review: { select: { hidden: true } } } });
    if (!reply) throw new NotFoundException('Reply not found.');
    if (!reply.userId || reply.userId !== userId) throw new ForbiddenException('Only the person who wrote this reply can change it.');
    if (reply.review.hidden) throw new ConflictException('The organisers removed this review, so its replies cannot be changed.');
    if (reply.body === body) return reviewReplyView(reply);
    const updated = await this.prisma.tourismReviewReply.update({ where: { id: replyId }, data: { body, editedAt: new Date() } });
    return reviewReplyView(updated);
  }

  /** The author or staff remove a reply. Staff removals are audited with the text that was removed. */
  async deleteReply(user: { id: string; role: string | null; email?: string }, replyId: string) {
    const reply = await this.prisma.tourismReviewReply.findUnique({ where: { id: replyId } });
    if (!reply) throw new NotFoundException('Reply not found.');
    const isAdmin = user.role === 'SUPER_ADMIN';
    const isAuthor = Boolean(reply.userId && reply.userId === user.id);
    if (!isAdmin && !isAuthor) throw new ForbiddenException('Only the person who wrote this reply or the organisers can delete it. You can report it instead.');
    await this.prisma.tourismReviewReply.delete({ where: { id: replyId } });
    if (isAdmin && !isAuthor) {
      await this.audit(actorFrom(user), 'TOURISM_REPLY_DELETED', `Deleted a reply by ${reply.authorName}: "${reply.body.slice(0, 300)}"`, replyId);
    }
    return { success: true };
  }

  /** The guest who wrote a review, or staff, delete it (with its conversation). Staff deletions are audited. */
  async deleteReview(user: { id: string; role: string | null; email?: string }, reviewId: string) {
    const r = await this.prisma.tourismReview.findUnique({ where: { id: reviewId }, include: { booking: { select: { reference: true } } } });
    if (!r) throw new NotFoundException('Review not found.');
    const isAdmin = user.role === 'SUPER_ADMIN';
    const isAuthor = Boolean(r.userId && r.userId === user.id);
    if (!isAdmin && !isAuthor) throw new ForbiddenException('Only the guest who wrote this review or the organisers can delete it. You can report it instead.');
    await this.prisma.tourismReview.delete({ where: { id: reviewId } });
    if (isAdmin && !isAuthor) {
      await this.audit(actorFrom(user), 'TOURISM_REVIEW_DELETED', `Deleted ${r.rating}★ review by ${r.authorName} on ${r.booking?.reference ?? r.bookingId}: "${(r.comment ?? '').slice(0, 300)}"`, reviewId);
      await this.notifyUser(r.userId, 'Your review was removed', 'The organisers removed your review because it did not follow the review guidelines.', '/trips');
    }
    return { success: true };
  }

  // ---------------------------------------------------------------- reports

  /**
   * Any signed-in member reports a review or a reply to the organisers (not their own). One open report per person
   * per item: reporting again just says it is already with the organisers.
   */
  async report(userId: string, target: { reviewId?: string; replyId?: string }, rawReason: string) {
    const reason = (rawReason ?? '').trim();
    if (reason.length < 3 || reason.length > 500) throw new BadRequestException('Give a short reason (3 to 500 characters).');

    let reviewId: string;
    let replyId: string | null = null;
    let snapshot: string;
    let snapshotAuthor: string;
    let authorId: string | null;
    if (target.replyId) {
      const reply = await this.prisma.tourismReviewReply.findUnique({ where: { id: target.replyId } });
      if (!reply) throw new NotFoundException('Reply not found.');
      reviewId = reply.reviewId;
      replyId = reply.id;
      snapshot = reply.body;
      snapshotAuthor = reply.authorName;
      authorId = reply.userId;
    } else {
      const review = await this.prisma.tourismReview.findUnique({ where: { id: target.reviewId! } });
      if (!review || review.hidden) throw new NotFoundException('Review not found.');
      reviewId = review.id;
      snapshot = review.comment ?? `${review.rating}★ rating without a comment`;
      snapshotAuthor = review.authorName;
      authorId = review.userId;
    }
    if (authorId && authorId === userId) throw new BadRequestException('You cannot report your own words. Edit or delete them instead.');

    const open = await this.prisma.tourismReviewReport.findFirst({ where: { reporterId: userId, reviewId, replyId, status: 'OPEN' } });
    if (open) return { success: true, alreadyReported: true };

    await this.prisma.tourismReviewReport.create({
      data: { reviewId, replyId, kind: replyId ? 'REPLY' : 'REVIEW', reporterId: userId, reason, snapshot: snapshot.slice(0, 1000), snapshotAuthor: snapshotAuthor.slice(0, 80) },
    });
    if (this.notifications) {
      await this.notifications.notifyAdmins({
        category: 'APPROVAL',
        title: `Reported ${replyId ? 'reply' : 'review'}: ${snapshotAuthor}`,
        message: `"${snapshot.slice(0, 120)}" (reason: ${reason.slice(0, 120)})`,
        href: '/admin/tourism/reviews',
      });
    }
    return { success: true, alreadyReported: false };
  }

  async adminListReports(status?: string) {
    const rows = await this.prisma.tourismReviewReport.findMany({
      where: status && ['OPEN', 'RESOLVED', 'DISMISSED'].includes(status) ? { status } : {},
      include: {
        reporter: { select: { firstName: true, lastName: true, email: true } },
        review: { select: { id: true, packageId: true, partnerId: true, hidden: true, comment: true, authorName: true, booking: { select: { packageTitle: true, partnerName: true } } } },
        reply: { select: { id: true, body: true, authorName: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 500,
    });
    const order = (s: string) => (s === 'OPEN' ? 0 : 1);
    return rows
      .sort((a, b) => order(a.status) - order(b.status) || b.createdAt.getTime() - a.createdAt.getTime())
      .map((r) => ({
        id: r.id,
        kind: r.kind === 'REPLY' ? ('REPLY' as const) : ('REVIEW' as const),
        reviewId: r.reviewId,
        replyId: r.replyId,
        reason: r.reason,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
        reporterName: r.reporter ? displayName(r.reporter) : 'Member',
        snapshot: r.snapshot,
        snapshotAuthor: r.snapshotAuthor,
        // What the content looks like now (it may have been edited, hidden or removed since).
        currentText: r.kind === 'REPLY' ? (r.reply?.body ?? null) : (r.review?.comment ?? null),
        contentRemoved: r.kind === 'REPLY' ? !r.reply : !r.review,
        reviewHidden: r.review?.hidden ?? false,
        packageId: r.review?.packageId ?? null,
        partnerId: r.review?.partnerId ?? null,
        packageTitle: r.review?.booking?.packageTitle ?? null,
        partnerName: r.review?.booking?.partnerName ?? null,
        action: r.action,
        resolvedBy: r.resolvedBy,
        resolvedAt: r.resolvedAt?.toISOString() ?? null,
        resolutionNote: r.resolutionNote,
      }));
  }

  /**
   * Staff close a report and, in the same step, act on the content: hide the review (the guest is told why), delete
   * it, or delete the reply. Other open reports about the same item are closed with it, and the reporters are told.
   */
  async adminResolveReport(actor: TourismActor, reportId: string, dto: { status: 'RESOLVED' | 'DISMISSED'; action?: ReportAction; note?: string }) {
    const report = await this.prisma.tourismReviewReport.findUnique({ where: { id: reportId } });
    if (!report) throw new NotFoundException('Report not found.');
    if (report.status !== 'OPEN') throw new ConflictException('This report was already handled.');
    const action: ReportAction = dto.status === 'DISMISSED' ? 'NONE' : (dto.action ?? 'NONE');
    const note = dto.note?.trim() || null;
    let done: string | null = null;

    // Other open reports this decision also answers, found before anything is removed (removal clears their links):
    // acting on a review covers reports on the review and on its replies; acting on a reply covers that reply;
    // keeping the content covers reports on exactly the same item.
    const coveredWhere: Prisma.TourismReviewReportWhereInput =
      (action === 'HIDE_REVIEW' || action === 'DELETE_REVIEW') && report.reviewId
        ? { reviewId: report.reviewId }
        : action === 'DELETE_REPLY' && report.replyId
          ? { replyId: report.replyId }
          : { reviewId: report.reviewId, replyId: report.replyId };
    const sameItem = await this.prisma.tourismReviewReport.findMany({
      where: { ...coveredWhere, status: 'OPEN', id: { not: report.id } },
      select: { id: true, reporterId: true },
    });

    if (action === 'HIDE_REVIEW') {
      if (!report.reviewId) throw new BadRequestException('The review is already gone.');
      await this.adminSetReviewHidden(actor, report.reviewId, true, note ?? 'Removed after a report: it did not follow the review guidelines.');
      done = 'HID_REVIEW';
    } else if (action === 'DELETE_REVIEW') {
      if (!report.reviewId) throw new BadRequestException('The review is already gone.');
      await this.deleteReview(actorUser(actor), report.reviewId);
      done = 'DELETED_REVIEW';
    } else if (action === 'DELETE_REPLY') {
      if (report.kind !== 'REPLY') throw new BadRequestException('This report is about a review, not a reply.');
      if (!report.replyId) throw new BadRequestException('The reply is already gone.');
      await this.deleteReply(actorUser(actor), report.replyId);
      done = 'DELETED_REPLY';
    }

    const closing = { status: dto.status, action: done ?? 'NONE', resolvedBy: actor.email, resolvedAt: new Date(), resolutionNote: note };
    await this.prisma.tourismReviewReport.updateMany({ where: { id: { in: [report.id, ...sameItem.map((s) => s.id)] } }, data: closing });

    await this.audit(
      actor,
      'TOURISM_REPORT_UPDATED',
      `${dto.status === 'DISMISSED' ? 'Dismissed' : 'Resolved'} report on ${report.kind === 'REPLY' ? 'a reply' : 'a review'} by ${report.snapshotAuthor ?? 'someone'}${done ? ` (${done.toLowerCase().replace('_', ' ')})` : ''}${note ? `: ${note}` : ''}`,
      report.id,
    );
    const reporters = [...new Set([report.reporterId, ...sameItem.map((s) => s.reporterId)])];
    for (const uid of reporters) {
      await this.notifyUser(
        uid,
        'Thanks for your report',
        done ? 'The organisers looked at what you reported and removed it.' : 'The organisers looked at what you reported and decided it can stay.',
        '/dashboard',
      );
    }
    return { success: true, action: done ?? 'NONE', closed: 1 + sameItem.length };
  }

  // ---------------------------------------------------------------- staff: reviews

  async adminListReviews() {
    const rows = await this.prisma.tourismReview.findMany({
      include: {
        booking: { select: { reference: true, packageTitle: true, partnerName: true, startDate: true } },
        replies: { orderBy: { createdAt: 'asc' } },
        _count: { select: { reports: { where: { status: 'OPEN' } } } },
      },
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

  // ================================================================ package reports (full CRUD)

  private packageReportView(r: {
    id: string;
    packageId: string | null;
    reporterId: string;
    category: string;
    reason: string;
    snapshotTitle: string;
    snapshotPartnerName: string;
    snapshotPriceInr: number;
    snapshotMapsUrl: string | null;
    status: string;
    action: string | null;
    resolvedBy: string | null;
    resolvedAt: Date | null;
    resolutionNote: string | null;
    createdAt: Date;
    updatedAt: Date;
    reporter?: { firstName: string | null; lastName: string | null; email: string | null; role: string | null } | null;
    package?: { id: string; title: string; status: string } | null;
  }) {
    return {
      id: r.id,
      packageId: r.packageId,
      packageStatus: r.package?.status ?? null,
      packageDeleted: !r.package,
      reporterId: r.reporterId,
      reporterName: r.reporter ? displayName(r.reporter) : 'Member',
      reporterEmail: r.reporter?.email ?? null,
      reporterRole: r.reporter?.role ?? null,
      category: r.category as PackageReportCategory,
      reason: r.reason,
      snapshotTitle: r.snapshotTitle || r.package?.title || 'Deleted package',
      snapshotPartnerName: r.snapshotPartnerName,
      snapshotPriceInr: r.snapshotPriceInr,
      snapshotMapsUrl: r.snapshotMapsUrl,
      status: r.status as 'OPEN' | 'RESOLVED' | 'DISMISSED',
      action: r.action,
      resolvedBy: r.resolvedBy,
      resolvedAt: r.resolvedAt?.toISOString() ?? null,
      resolutionNote: r.resolutionNote,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  /** Create a report against a tourism package (any signed-in user except the owning partner). */
  async createPackageReport(userId: string, packageId: string, dto: CreateTourismPackageReportDto) {
    const reason = (dto.reason ?? '').trim();
    if (reason.length < 3 || reason.length > 500) {
      throw new BadRequestException('Give a short reason (3 to 500 characters).');
    }
    if (!(PACKAGE_REPORT_CATEGORIES as readonly string[]).includes(dto.category)) {
      throw new BadRequestException('Choose a valid report category.');
    }
    const pkg = await this.prisma.tourismPackage.findUnique({
      where: { id: packageId },
      include: { partner: { select: { userId: true, businessName: true } } },
    });
    if (!pkg) throw new NotFoundException('Package not found.');
    if (pkg.partner.userId === userId) {
      throw new BadRequestException('You cannot report your own package.');
    }

    const existing = await this.prisma.tourismPackageReport.findFirst({
      where: { packageId, reporterId: userId, status: 'OPEN' },
      include: {
        reporter: { select: { firstName: true, lastName: true, email: true, role: true } },
        package: { select: { id: true, title: true, status: true } },
      },
    });
    if (existing) {
      return { success: true, alreadyReported: true, report: this.packageReportView(existing) };
    }

    const created = await this.prisma.tourismPackageReport.create({
      data: {
        packageId: pkg.id,
        reporterId: userId,
        category: dto.category,
        reason,
        snapshotTitle: pkg.title.slice(0, 120),
        snapshotPartnerName: pkg.partner.businessName.slice(0, 128),
        snapshotPriceInr: pkg.priceInr,
        snapshotMapsUrl: pkg.mapsUrl ?? null,
      },
      include: {
        reporter: { select: { firstName: true, lastName: true, email: true, role: true } },
        package: { select: { id: true, title: true, status: true } },
      },
    });
    if (this.notifications) {
      await this.notifications.notifyAdmins({
        category: 'APPROVAL',
        title: `Reported package: ${pkg.title}`,
        message: `${created.reporter ? displayName(created.reporter) : 'A user'} reported "${pkg.title}" (${dto.category.replace(/_/g, ' ').toLowerCase()}): "${reason.slice(0, 120)}"`,
        href: '/admin/moderation-reports?tab=packages',
      });
    }
    return { success: true, alreadyReported: false, report: this.packageReportView(created) };
  }

  /** List all package reports filed by the signed-in user. */
  async listMyPackageReports(userId: string) {
    const rows = await this.prisma.tourismPackageReport.findMany({
      where: { reporterId: userId },
      include: {
        reporter: { select: { firstName: true, lastName: true, email: true, role: true } },
        package: { select: { id: true, title: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map((r) => this.packageReportView(r));
  }

  /** Edit my own OPEN package report. */
  async updateMyPackageReport(userId: string, reportId: string, dto: UpdateTourismPackageReportDto) {
    const report = await this.prisma.tourismPackageReport.findUnique({ where: { id: reportId } });
    if (!report) throw new NotFoundException('Report not found.');
    if (report.reporterId !== userId) throw new ForbiddenException('You can only edit your own report.');
    if (report.status !== 'OPEN') throw new ConflictException('This report has already been reviewed and cannot be edited.');

    const data: { category?: string; reason?: string } = {};
    if (dto.category !== undefined) {
      if (!(PACKAGE_REPORT_CATEGORIES as readonly string[]).includes(dto.category)) {
        throw new BadRequestException('Choose a valid report category.');
      }
      data.category = dto.category;
    }
    if (dto.reason !== undefined) {
      const reason = dto.reason.trim();
      if (reason.length < 3 || reason.length > 500) {
        throw new BadRequestException('Give a short reason (3 to 500 characters).');
      }
      data.reason = reason;
    }
    if (!Object.keys(data).length) throw new BadRequestException('Nothing changed.');

    const updated = await this.prisma.tourismPackageReport.update({
      where: { id: reportId },
      data,
      include: {
        reporter: { select: { firstName: true, lastName: true, email: true, role: true } },
        package: { select: { id: true, title: true, status: true } },
      },
    });
    return this.packageReportView(updated);
  }

  /** Delete/withdraw my own OPEN package report. */
  async deleteMyPackageReport(userId: string, reportId: string) {
    const report = await this.prisma.tourismPackageReport.findUnique({ where: { id: reportId } });
    if (!report) throw new NotFoundException('Report not found.');
    if (report.reporterId !== userId) throw new ForbiddenException('You can only delete your own report.');
    if (report.status !== 'OPEN') throw new ConflictException('This report has already been reviewed and cannot be deleted.');
    await this.prisma.tourismPackageReport.delete({ where: { id: reportId } });
    return { success: true };
  }

  /** Admin: list all tourism package reports (open first). */
  async adminListPackageReports(status?: string) {
    const rows = await this.prisma.tourismPackageReport.findMany({
      where: status && ['OPEN', 'RESOLVED', 'DISMISSED'].includes(status) ? { status } : {},
      include: {
        reporter: { select: { firstName: true, lastName: true, email: true, role: true } },
        package: { select: { id: true, title: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    const order = (s: string) => (s === 'OPEN' ? 0 : 1);
    return rows.sort((a, b) => order(a.status) - order(b.status) || b.createdAt.getTime() - a.createdAt.getTime()).map((r) => this.packageReportView(r));
  }

  /** Admin: resolve or dismiss a package report, optionally hiding or deleting the package in the same step. */
  async adminResolvePackageReport(actor: TourismActor, reportId: string, dto: ResolveTourismPackageReportDto) {
    const report = await this.prisma.tourismPackageReport.findUnique({
      where: { id: reportId },
      include: { package: { include: { partner: { select: { userId: true, businessName: true } } } } },
    });
    if (!report) throw new NotFoundException('Report not found.');
    if (report.status !== 'OPEN') throw new ConflictException('This report was already handled.');

    const action: PackageReportAction = dto.status === 'DISMISSED' ? 'NONE' : (dto.action ?? 'NONE');
    const note = dto.note?.trim() || null;
    let done = 'NONE';

    const siblingWhere: Prisma.TourismPackageReportWhereInput = report.packageId
      ? { packageId: report.packageId, status: 'OPEN', id: { not: report.id } }
      : { id: '__never__' };
    const siblings = report.packageId
      ? await this.prisma.tourismPackageReport.findMany({ where: siblingWhere, select: { id: true, reporterId: true } })
      : [];

    if (action === 'HIDE_PACKAGE') {
      if (!report.package) throw new BadRequestException('This package no longer exists.');
      const why = note ?? 'Hidden after a user report pending review.';
      await this.prisma.tourismPackage.update({
        where: { id: report.package.id },
        data: { status: 'HIDDEN', adminNote: why, featured: false },
      });
      await this.notifyUser(
        report.package.partner.userId,
        `Package hidden: ${report.package.title}`,
        `The organisers hid your package after a report: ${why}`,
        '/dashboard/tourism/packages',
      );
      done = 'HID_PACKAGE';
    } else if (action === 'DELETE_PACKAGE') {
      if (!report.package) throw new BadRequestException('This package no longer exists.');
      const activeBookings = await this.prisma.tourismBooking.count({
        where: { packageId: report.package.id, status: { in: ['REQUESTED', 'AWAITING_PAYMENT', 'CONFIRMED', 'CHECKED_IN'] } },
      });
      if (activeBookings > 0) {
        throw new ConflictException(`Cannot delete: ${activeBookings} active booking(s) exist. Hide the package instead.`);
      }
      await this.prisma.tourismPackage.delete({ where: { id: report.package.id } });
      await this.notifyUser(
        report.package.partner.userId,
        `Package removed: ${report.package.title}`,
        note ? `The organisers removed your package after a report: ${note}` : 'The organisers removed your package after a report.',
        '/dashboard/tourism/packages',
      );
      done = 'DELETED_PACKAGE';
    }

    const closing = {
      status: dto.status,
      action: done,
      resolvedBy: actor.email,
      resolvedAt: new Date(),
      resolutionNote: note,
    };
    await this.prisma.tourismPackageReport.updateMany({
      where: { id: { in: [report.id, ...siblings.map((s) => s.id)] } },
      data: closing,
    });
    await this.audit(
      actor,
      'TOURISM_PACKAGE_REPORT_UPDATED',
      `${dto.status === 'DISMISSED' ? 'Dismissed' : 'Resolved'} report on "${report.snapshotTitle}" (${done})${note ? `: ${note}` : ''}`,
      report.id,
    );

    const reporters = [...new Set([report.reporterId, ...siblings.map((s) => s.reporterId)])];
    for (const uid of reporters) {
      await this.notifyUser(
        uid,
        'Update on your package report',
        done !== 'NONE'
          ? `We reviewed your report about "${report.snapshotTitle}" and took action.`
          : `We reviewed your report about "${report.snapshotTitle}".${note ? ` Note: ${note}` : ''}`,
        '/trips',
      );
    }
    return { success: true, action: done, closed: 1 + siblings.length };
  }

  /** Admin: permanently delete a package report. */
  async adminDeletePackageReport(actor: TourismActor, reportId: string) {
    const report = await this.prisma.tourismPackageReport.findUnique({ where: { id: reportId } });
    if (!report) throw new NotFoundException('Report not found.');
    await this.prisma.tourismPackageReport.delete({ where: { id: reportId } });
    await this.audit(actor, 'TOURISM_PACKAGE_REPORT_DELETED', `Deleted package report on "${report.snapshotTitle}"`, reportId);
    return { success: true };
  }
}

/** Who is writing under a review (from the signed-in account). */
export interface ReviewUser {
  id: string;
  role: string | null;
  firstName: string | null;
  lastName: string | null;
}

function actorFrom(user: { id: string; role: string | null; email?: string }): TourismActor {
  return { id: user.id, email: user.email ?? '', role: user.role ?? 'SUPER_ADMIN' };
}

function actorUser(actor: TourismActor) {
  return { id: actor.id, role: actor.role, email: actor.email };
}
