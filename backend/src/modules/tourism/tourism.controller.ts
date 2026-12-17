import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { BookingNoteDto, CreateTourismBookingDto, CreateTourismPackageDto, RequiredReasonDto, UpdateTourismPackageDto } from './dto/tourism.dto';
import { PACKAGE_KINDS } from './tourism.rules';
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
  constructor(private readonly tourism: TourismService) {}

  // ---------------------------------------------------------------- public

  @Public()
  @Get('packages')
  @ApiOperation({ summary: 'Approved tourism packages (stays, packages, transport, tours) for the website' })
  @ApiQuery({ name: 'kind', required: false, enum: PACKAGE_KINDS })
  listPackages(@Query('kind') kind?: string) {
    const k = (PACKAGE_KINDS as readonly string[]).includes(kind ?? '') ? kind : undefined;
    return this.tourism.listPublicPackages(k);
  }

  @Public()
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

  @Post('bookings/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel my booking (paid bookings: until the day before it starts, refund per policy)' })
  cancelMyBooking(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: BookingNoteDto) {
    return this.tourism.cancelMyBooking(auth.dbUser.id, id, dto.note);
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
}
