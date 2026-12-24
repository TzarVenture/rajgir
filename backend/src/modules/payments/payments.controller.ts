import { Body, Controller, ParseUUIDPipe, Headers, HttpCode, HttpStatus, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { CreateVendorStallOrderDto, VerifyPaymentDto } from './dto/payments.dto';
import { PaymentsService } from './payments.service';
import { SponsorPaymentsService } from './sponsor-payments.service';
import { TourismPaymentsService } from './tourism-payments.service';
import { SponsorPaymentOrderDto } from '../sponsors/dto/sponsors.dto';
import { TourismBookingOrderDto } from '../tourism/dto/tourism.dto';

@ApiTags('Payments')
@ApiBearerAuth()
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly tourism: TourismPaymentsService,
    private readonly sponsor: SponsorPaymentsService,
  ) {}

  @Post('runner/order')
  @Roles(Role.RUNNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create (or reuse) the payment order for the race I am paying for (?checkout=, default the latest)' })
  createRunnerOrder(@CurrentUser() auth: AuthContext, @Query('checkout', new ParseUUIDPipe({ optional: true })) checkout?: string) {
    return this.payments.createRunnerOrder(auth.dbUser.id, checkout);
  }

  @Post('runner/verify')
  @Roles(Role.RUNNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify the payment Checkout reported and confirm my registration' })
  verifyRunnerPayment(@CurrentUser() auth: AuthContext, @Body() dto: VerifyPaymentDto) {
    return this.payments.verifyRunnerPayment(auth.dbUser.id, dto);
  }

  @Post('vendor/stall-order')
  @Roles(Role.VENDOR)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create (or reuse) a Razorpay order to acquire an available expo stall' })
  createVendorStallOrder(@CurrentUser() auth: AuthContext, @Body() dto: CreateVendorStallOrderDto) {
    return this.payments.createVendorStallOrder(auth.dbUser.id, dto.stallId);
  }

  @Post('vendor/stall-verify')
  @Roles(Role.VENDOR)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify Razorpay stall payment and lock the stall for this vendor' })
  verifyVendorStallPayment(@CurrentUser() auth: AuthContext, @Body() dto: VerifyPaymentDto) {
    return this.payments.verifyVendorStallPayment(auth.dbUser.id, dto);
  }

  @Post('tourism/order')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create (or reuse) the payment order for my accepted tourism booking' })
  createTourismOrder(@CurrentUser() auth: AuthContext, @Body() dto: TourismBookingOrderDto) {
    return this.tourism.createOrder(auth.dbUser.id, dto.bookingId);
  }

  @Post('tourism/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify a tourism booking payment and confirm the booking' })
  verifyTourismPayment(@CurrentUser() auth: AuthContext, @Body() dto: VerifyPaymentDto) {
    return this.tourism.verify(auth.dbUser.id, dto);
  }

  @Post('sponsor/order')
  @Roles(Role.SPONSOR)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create (or reuse) the payment order for a payment request the organisers released to me' })
  createSponsorOrder(@CurrentUser() auth: AuthContext, @Body() dto: SponsorPaymentOrderDto) {
    return this.sponsor.createOrder(auth.dbUser.id, dto.paymentId);
  }

  @Post('sponsor/verify')
  @Roles(Role.SPONSOR)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify a sponsor payment and mark the request paid' })
  verifySponsorPayment(@CurrentUser() auth: AuthContext, @Body() dto: VerifyPaymentDto) {
    return this.sponsor.verify(auth.dbUser.id, dto);
  }

  /**
   * Called by Razorpay, not by a signed-in user: no session, so it is the one public payments route.
   * Authenticity comes from the HMAC signature over the raw body. Not rate limited (the gateway retries).
   */
  @Public()
  @SkipThrottle()
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Razorpay webhook (signature verified)' })
  webhook(
    @Req() req: { rawBody?: Buffer },
    @Headers('x-razorpay-signature') signature: string | undefined,
    @Headers('x-razorpay-event-id') eventId: string | undefined,
  ) {
    return this.payments.handleWebhook(req.rawBody, signature, eventId);
  }
}
