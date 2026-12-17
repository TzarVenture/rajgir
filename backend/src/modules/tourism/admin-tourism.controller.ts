import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { FeatureTourismPackageDto, MarkTourismRefundedDto, RequiredReasonDto, ReviewTourismPackageDto } from './dto/tourism.dto';
import { TourismActor, TourismService } from './tourism.service';

const uuid = new ParseUUIDPipe();

function actorOf(auth: AuthContext): TourismActor {
  return { id: auth.dbUser.id, email: auth.dbUser.email ?? '', role: auth.dbUser.role ?? Role.SUPER_ADMIN };
}

/** Staff oversight of the tourism marketplace: package review, all bookings, cancellations and refunds. */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('admin/tourism')
export class AdminTourismController {
  constructor(private readonly tourism: TourismService) {}

  @Get('packages')
  @ApiOperation({ summary: 'All tourism packages with partner and booking counts' })
  packages() {
    return this.tourism.adminListPackages();
  }

  @Post('packages/:id/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve, reject or hide a tourism package' })
  review(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: ReviewTourismPackageDto) {
    return this.tourism.reviewPackage(actorOf(auth), id, dto.decision, dto.note);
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
}
