import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/guards/roles.guard';
import {
  BookingNoteDto,
  CreateTourismBookingDto,
  CreateTourismPackageDto,
  CreateTourismReviewDto,
  RequiredReasonDto,
  TourismReviewReplyDto,
  UpdateTourismPackageDto,
  UpdateTourismPartnerDetailsDto,
} from './dto/tourism.dto';
import { TourismPartnerService } from './tourism-partner.service';
import { MAX_PARTNER_DOC_BYTES, PACKAGE_KINDS, PARTNER_DOC_TYPES } from './tourism.rules';
import { MAX_PACKAGE_PHOTO_BYTES, TourismService } from './tourism.service';

const uuid = new ParseUUIDPipe();

/**
 * Tourism marketplace for guests and partners.
 *  - public: approved packages for the website (read-only)
 *  - any signed-in member: request, view and cancel their own bookings (payment is under /payments/tourism)
 *  - TOURISM_PARTNER: manage their own packages and answer bookings of their own packages
 */
@ApiTags('Tourism')
@ApiBearerAuth()
@Controller('tourism')
export class TourismController {
  constructor(
    private readonly tourism: TourismService,
    private readonly partners: TourismPartnerService,
  ) {}

  // ---------------------------------------------------------------- public

  @Public()
  @SkipThrottle()
  @Get('packages')
  @ApiOperation({ summary: 'Approved tourism packages (stays, packages, transport, tours) for the website' })
  @ApiQuery({ name: 'kind', required: false, enum: PACKAGE_KINDS })
  listPackages(@Query('kind') kind?: string) {
    const k = (PACKAGE_KINDS as readonly string[]).includes(kind ?? '') ? kind : undefined;
    return this.tourism.listPublicPackages(k);
  }

  @Public()
  @SkipThrottle()
  @Get('meta')
  @ApiOperation({ summary: 'Amenity list, document types and the start line (for filters and the map)' })
  meta() {
    return this.tourism.meta();
  }

  @Public()
  @SkipThrottle()
  @Get('partners/:id')
  @ApiOperation({ summary: 'A hotel or operator page: its live offers grouped, amenities, map pin and reviews' })
  getPartner(@Param('id', uuid) id: string) {
    return this.tourism.getPublicPartner(id);
  }

  @Public()
  @SkipThrottle()
  @Get('packages/:id')
  @ApiOperation({ summary: 'One approved package with the places left per date' })
  getPackage(@Param('id', uuid) id: string) {
    return this.tourism.getPublicPackage(id);
  }

  // ---------------------------------------------------------------- guests (any signed-in member)

  @Post('bookings')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Request a booking; the partner accepts, then the guest pays' })
  createBooking(@CurrentUser() auth: AuthContext, @Body() dto: CreateTourismBookingDto) {
    return this.tourism.createBooking(auth.dbUser.id, dto);
  }

  @Get('bookings/me')
  @ApiOperation({ summary: 'My tourism bookings' })
  myBookings(@CurrentUser() auth: AuthContext) {
    return this.tourism.listMyBookings(auth.dbUser.id);
  }

  @Get('bookings/:id')
  @ApiOperation({ summary: 'One of my bookings, with what the voucher and payment receipt need' })
  myBooking(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.tourism.getMyBooking(auth.dbUser.id, id);
  }

  @Post('bookings/:id/review')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Rate a stay or tour after it happened (sending again changes the review)' })
  review(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: CreateTourismReviewDto) {
    return this.partners.writeReview(auth.dbUser.id, id, dto);
  }

  @Post('bookings/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel my booking (paid bookings: until the day before it starts, refund per policy)' })
  cancelMyBooking(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: BookingNoteDto) {
    return this.tourism.cancelMyBooking(auth.dbUser.id, id, dto.note);
  }

  // ---------------------------------------------------------------- partner: business details and verification

  @Get('partner/details')
  @Roles(Role.TOURISM_PARTNER)
  @ApiOperation({ summary: 'My map pin, amenities and verification status with documents' })
  partnerDetails(@CurrentUser() auth: AuthContext) {
    return this.partners.getDetails(auth.dbUser.id);
  }

  @Patch('partner/details')
  @Roles(Role.TOURISM_PARTNER)
  @ApiOperation({ summary: 'Set my map pin and property amenities' })
  updatePartnerDetails(@CurrentUser() auth: AuthContext, @Body() dto: UpdateTourismPartnerDetailsDto) {
    return this.partners.updateDetails(auth.dbUser.id, dto);
  }

  @Post('partner/documents')
  @Roles(Role.TOURISM_PARTNER)
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_PARTNER_DOC_BYTES, files: 1, fields: 0 } }))
  @ApiOperation({ summary: 'Upload a verification document (PDF, JPEG or PNG, up to 5 MB)' })
  @ApiConsumes('multipart/form-data')
  @ApiQuery({ name: 'type', enum: PARTNER_DOC_TYPES })
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  uploadDocument(@CurrentUser() auth: AuthContext, @Query('type') type: string, @UploadedFile() file?: { buffer?: Buffer }) {
    return this.partners.uploadDocument(auth.dbUser.id, type, file);
  }

  @Delete('partner/documents/:docId')
  @Roles(Role.TOURISM_PARTNER)
  @ApiOperation({ summary: 'Remove a verification document' })
  removeDocument(@CurrentUser() auth: AuthContext, @Param('docId', uuid) docId: string) {
    return this.partners.removeDocument(auth.dbUser.id, docId);
  }

  @Post('partner/verification/request')
  @Roles(Role.TOURISM_PARTNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ask the organisers to verify my documents' })
  requestVerification(@CurrentUser() auth: AuthContext) {
    return this.partners.requestVerification(auth.dbUser.id);
  }

  @Get('partner/reviews')
  @Roles(Role.TOURISM_PARTNER)
  @ApiOperation({ summary: 'Guest reviews of my offers' })
  partnerReviews(@CurrentUser() auth: AuthContext) {
    return this.partners.partnerReviews(auth.dbUser.id);
  }

  @Post('partner/reviews/:id/reply')
  @Roles(Role.TOURISM_PARTNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reply publicly to a review (empty removes the reply)' })
  replyToReview(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: TourismReviewReplyDto) {
    return this.partners.replyToReview(auth.dbUser.id, id, dto.reply);
  }

  // ---------------------------------------------------------------- partner: packages

  @Get('partner/packages')
  @Roles(Role.TOURISM_PARTNER)
  @ApiOperation({ summary: 'My packages with their review status and booking counts' })
  partnerPackages(@CurrentUser() auth: AuthContext) {
    return this.tourism.listPartnerPackages(auth.dbUser.id);
  }

  @Post('partner/packages')
  @Roles(Role.TOURISM_PARTNER)
  @ApiOperation({ summary: 'Create a package (as a draft)' })
  createPackage(@CurrentUser() auth: AuthContext, @Body() dto: CreateTourismPackageDto) {
    return this.tourism.createPackage(auth.dbUser.id, dto);
  }

  @Patch('partner/packages/:id')
  @Roles(Role.TOURISM_PARTNER)
  @ApiOperation({ summary: 'Edit a package (edits to a live package, other than capacity, go back to review)' })
  updatePackage(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: UpdateTourismPackageDto) {
    return this.tourism.updatePackage(auth.dbUser.id, id, dto);
  }

  @Post('partner/packages/:id/submit')
  @Roles(Role.TOURISM_PARTNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Submit a package for staff review' })
  submitPackage(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.tourism.submitPackage(auth.dbUser.id, id);
  }

  @Post('partner/packages/:id/withdraw')
  @Roles(Role.TOURISM_PARTNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Take a package off the website (existing bookings stay)' })
  withdrawPackage(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.tourism.withdrawPackage(auth.dbUser.id, id);
  }

  @Delete('partner/packages/:id')
  @Roles(Role.TOURISM_PARTNER)
  @ApiOperation({ summary: 'Delete a package that never had bookings' })
  deletePackage(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.tourism.deletePackage(auth.dbUser.id, id);
  }

  @Post('partner/packages/:id/photo')
  @Roles(Role.TOURISM_PARTNER)
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_PACKAGE_PHOTO_BYTES, files: 1, fields: 0 } }))
  @ApiOperation({ summary: 'Upload the package photo (JPEG, PNG or WebP, up to 3 MB)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  uploadPhoto(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @UploadedFile() file?: { buffer?: Buffer }) {
    return this.tourism.setPackagePhoto(auth.dbUser.id, id, file);
  }

  @Delete('partner/packages/:id/photo')
  @Roles(Role.TOURISM_PARTNER)
  @ApiOperation({ summary: 'Remove the package photo' })
  removePhoto(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.tourism.removePackagePhoto(auth.dbUser.id, id);
  }

  // ---------------------------------------------------------------- partner: bookings

  @Get('partner/bookings')
  @Roles(Role.TOURISM_PARTNER)
  @ApiOperation({ summary: 'Booking requests and bookings of my packages' })
  partnerBookings(@CurrentUser() auth: AuthContext) {
    return this.tourism.listPartnerBookings(auth.dbUser.id);
  }

  @Post('partner/bookings/:id/accept')
  @Roles(Role.TOURISM_PARTNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept a request; the guest is asked to pay' })
  accept(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: BookingNoteDto) {
    return this.tourism.acceptBooking(auth.dbUser.id, id, dto.note);
  }

  @Post('partner/bookings/:id/decline')
  @Roles(Role.TOURISM_PARTNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Decline an unpaid request (reason shown to the guest)' })
  decline(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: RequiredReasonDto) {
    return this.tourism.declineBooking(auth.dbUser.id, id, dto.reason);
  }

  @Post('partner/bookings/:id/check-in')
  @Roles(Role.TOURISM_PARTNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a confirmed guest as arrived' })
  checkIn(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.tourism.markArrival(auth.dbUser.id, id, 'CHECKED_IN');
  }

  @Post('partner/bookings/:id/no-show')
  @Roles(Role.TOURISM_PARTNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a confirmed guest as a no-show' })
  noShow(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.tourism.markArrival(auth.dbUser.id, id, 'NO_SHOW');
  }

  @Post('partner/bookings/:id/cancel')
  @Roles(Role.TOURISM_PARTNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a paid booking you cannot host (the guest is refunded in full)' })
  partnerCancel(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: RequiredReasonDto) {
    return this.tourism.partnerCancelBooking(auth.dbUser.id, id, dto.reason);
  }

  // ---------------------------------------------------------------- threaded review replies, delete & reports

  @Post('reviews/:id/replies')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Reply to a tourism review (auto-badged Owner or Admin)' })
  addReviewReply(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: { body?: string }) {
    return this.partners.addReply(
      { id: auth.dbUser.id, role: auth.dbUser.role ?? null, firstName: auth.dbUser.firstName ?? '', lastName: auth.dbUser.lastName ?? '' },
      id,
      body?.body ?? '',
    );
  }

  @Delete('reviews/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a review (author or admin only)' })
  deleteReview(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.partners.deleteReview({ id: auth.dbUser.id, role: auth.dbUser.role ?? null, email: auth.dbUser.email ?? '' }, id);
  }

  @Patch('replies/:replyId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Edit your own review reply' })
  updateReply(@CurrentUser() auth: AuthContext, @Param('replyId', uuid) replyId: string, @Body() body: { body?: string }) {
    return this.partners.updateReply(auth.dbUser.id, replyId, body?.body ?? '');
  }

  @Delete('replies/:replyId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a review reply (author or admin only)' })
  deleteReply(@CurrentUser() auth: AuthContext, @Param('replyId', uuid) replyId: string) {
    return this.partners.deleteReply({ id: auth.dbUser.id, role: auth.dbUser.role ?? null, email: auth.dbUser.email ?? '' }, replyId);
  }

  @Post('reviews/:id/report')
  @Roles(Role.TOURISM_PARTNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Owner reports a guest review to admin' })
  reportReview(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: RequiredReasonDto) {
    return this.partners.reportReview(auth.dbUser.id, id, dto.reason);
  }

  @Post('replies/:replyId/report')
  @Roles(Role.TOURISM_PARTNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Owner reports a reply to admin' })
  reportReply(@CurrentUser() auth: AuthContext, @Param('replyId', uuid) replyId: string, @Body() dto: RequiredReasonDto) {
    return this.partners.reportReply(auth.dbUser.id, replyId, dto.reason);
  }
}
