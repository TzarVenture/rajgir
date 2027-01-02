import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import {
  AdminEditTourismBookingDto,
  AdminUpdateTourismPackageDto,
  FeatureTourismPackageDto,
  MarkTourismRefundedDto,
  RequiredReasonDto,
  ResolveTourismPackageReportDto,
  ResolveTourismReviewReportDto,
  ReviewTourismPackageDto,
  TourismReviewVisibilityDto,
  VerifyTourismPartnerDto,
} from './dto/tourism.dto';
import { TourismPartnerService } from './tourism-partner.service';
import { TourismActor, TourismService } from './tourism.service';

const uuid = new ParseUUIDPipe();

function actorOf(auth: AuthContext): TourismActor {
  return { id: auth.dbUser.id, email: auth.dbUser.email ?? '', role: auth.dbUser.role ?? Role.SUPER_ADMIN };
}

/** Staff oversight of the tourism marketplace: package review and edits, bookings, refunds, partner verification, reviews. */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('admin/tourism')
export class AdminTourismController {
  constructor(
    private readonly tourism: TourismService,
    private readonly partners: TourismPartnerService,
  ) {}

  @Get('packages')
  @ApiOperation({ summary: 'All tourism packages with partner and booking counts' })
  packages() {
    return this.tourism.adminListPackages();
  }

  @Post('packages/:id/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve, reject or hide a tourism package' })
  review(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: ReviewTourismPackageDto) {
    return this.tourism.reviewPackage(actorOf(auth), id, dto.decision, dto.note, dto.version);
  }

  @Patch('packages/:id')
  @ApiOperation({ summary: 'Correct a package (price, dates, wording...); the partner is told why' })
  updatePackage(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: AdminUpdateTourismPackageDto) {
    return this.tourism.adminUpdatePackage(actorOf(auth), id, dto);
  }

  @Post('packages/:id/feature')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Feature (or stop featuring) a live package' })
  feature(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: FeatureTourismPackageDto) {
    return this.tourism.featurePackage(actorOf(auth), id, dto.featured);
  }

  @Delete('packages/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a tourism package (if no active bookings)' })
  deletePackage(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.tourism.adminDeletePackage(actorOf(auth), id);
  }

  @Get('bookings')
  @ApiOperation({ summary: 'All tourism bookings' })
  bookings() {
    return this.tourism.adminListBookings();
  }

  @Patch('bookings/:id')
  @ApiOperation({ summary: 'Correct a booking: dates, rooms, guests, guest details, price (unpaid only)' })
  editBooking(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: AdminEditTourismBookingDto) {
    return this.tourism.adminEditBooking(actorOf(auth), id, dto);
  }

  @Post('bookings/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a booking (paid bookings are flagged for refund)' })
  cancel(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: RequiredReasonDto) {
    return this.tourism.adminCancelBooking(actorOf(auth), id, dto.reason);
  }

  @Post('bookings/:id/refunded')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record a refund made in the Razorpay dashboard' })
  refunded(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: MarkTourismRefundedDto) {
    return this.tourism.markRefunded(actorOf(auth), id, dto);
  }

  @Get('partners')
  @ApiOperation({ summary: 'Tourism partners with map pin, amenities and verification documents' })
  partnersList() {
    return this.partners.adminListPartners();
  }

  @Post('partners/:id/verification')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a partner verified, or send the documents back with a note' })
  verify(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: VerifyTourismPartnerDto) {
    return this.partners.adminVerify(actorOf(auth), id, dto);
  }

  @Get('partners/:id/documents/:docId')
  @ApiOperation({ summary: "Open a partner's verification document" })
  async document(@Param('id', uuid) id: string, @Param('docId', uuid) docId: string, @Res({ passthrough: true }) res: Response) {
    const file = await this.partners.adminDocument(id, docId);
    res.set({
      'Content-Type': file.contentType,
      'Content-Disposition': `inline; filename="${file.filename}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(file.body);
  }

  @Get('reviews')
  @ApiOperation({ summary: 'All guest reviews' })
  reviews() {
    return this.partners.adminListReviews();
  }

  @Post('reviews/:id/visibility')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Hide a review (reason shown to the guest) or show it again' })
  reviewVisibility(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: TourismReviewVisibilityDto) {
    return this.partners.adminSetReviewHidden(actorOf(auth), id, dto.hidden, dto.reason);
  }

  @Delete('reviews/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Admin deletes a review permanently' })
  deleteReview(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.partners.deleteReview(actorOf(auth), id);
  }

  @Delete('replies/:replyId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Admin deletes a review reply permanently' })
  deleteReply(@CurrentUser() auth: AuthContext, @Param('replyId', uuid) replyId: string) {
    return this.partners.deleteReply(actorOf(auth), replyId);
  }

  @Get('reports')
  @ApiOperation({ summary: 'Reports on reviews and replies (open first), with a copy of what was reported' })
  @ApiQuery({ name: 'status', required: false, enum: ['OPEN', 'RESOLVED', 'DISMISSED'] })
  reports(@Query('status') status?: string) {
    return this.partners.adminListReports(status);
  }

  @Post('reports/:id/resolve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Close a report: keep the content, or hide/delete it in the same step' })
  resolveReport(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: ResolveTourismReviewReportDto) {
    return this.partners.adminResolveReport(actorOf(auth), id, dto);
  }

  @Get('package-reports')
  @ApiOperation({ summary: 'All tourism package reports (open first), with snapshot evidence' })
  @ApiQuery({ name: 'status', required: false, enum: ['OPEN', 'RESOLVED', 'DISMISSED'] })
  packageReports(@Query('status') status?: string) {
    return this.partners.adminListPackageReports(status);
  }

  @Patch('package-reports/:reportId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resolve or dismiss a package report (optionally hide or delete the package)' })
  resolvePackageReport(
    @CurrentUser() auth: AuthContext,
    @Param('reportId', uuid) reportId: string,
    @Body() dto: ResolveTourismPackageReportDto,
  ) {
    return this.partners.adminResolvePackageReport(actorOf(auth), reportId, dto);
  }

  @Delete('package-reports/:reportId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Permanently delete a tourism package report' })
  deletePackageReport(@CurrentUser() auth: AuthContext, @Param('reportId', uuid) reportId: string) {
    return this.partners.adminDeletePackageReport(actorOf(auth), reportId);
  }
}
