import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { ApprovedInfluencerGuard } from './approved-influencer.guard';
import {
  CreateInfluencerDto,
  CreateReferralLinkDto,
  ReferralClickDto,
  ReferralRequestDto,
  RegisterInfluencerWithAccountDto,
  SocialAccountDto,
  UpdateInfluencerDto,
  UpdateReferralLinkDto,
  UpdateSocialAccountDto,
} from './dto/create-influencer.dto';
import { SavePayoutDetailsDto } from './dto/payout.dto';
import { InfluencersService } from './influencers.service';
import { PayoutsService } from './payouts.service';
import { ReferralsService } from './referrals.service';

const perMinute = (limit: number) => ({ default: { limit, ttl: 60_000 } });
const uuid = new ParseUUIDPipe();

@ApiTags('Influencers')
@ApiBearerAuth()
@Controller('influencers')
export class InfluencersController {
  constructor(
    private readonly influencers: InfluencersService,
    private readonly referrals: ReferralsService,
    private readonly payouts: PayoutsService,
  ) {}

  @Public()
  @Throttle(perMinute(5))
  @Post('register-with-account')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create an account and apply as an influencer in one step' })
  registerWithAccount(@Body() dto: RegisterInfluencerWithAccountDto) {
    return this.influencers.registerInfluencerWithAccount(dto);
  }

  @Post('register')
  @Throttle(perMinute(5))
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Apply as an influencer with the signed-in account' })
  register(@CurrentUser() auth: AuthContext, @Body() dto: CreateInfluencerDto) {
    return this.influencers.registerInfluencer(auth.dbUser.id, dto);
  }

  @Public()
  @Get('options')
  @ApiOperation({ summary: 'What the application form needs to know' })
  options() {
    return this.influencers.options();
  }

  @Get('me')
  @Roles(Role.INFLUENCER)
  @ApiOperation({ summary: 'My influencer profile, status and social accounts' })
  me(@CurrentUser() auth: AuthContext) {
    return this.influencers.me(auth.dbUser.id);
  }

  @Patch('me')
  @Roles(Role.INFLUENCER)
  updateMe(@CurrentUser() auth: AuthContext, @Body() dto: UpdateInfluencerDto) {
    return this.influencers.updateMe(auth.dbUser.id, dto);
  }

  @Post('me/resubmit')
  @Roles(Role.INFLUENCER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Apply again after a rejection' })
  resubmit(@CurrentUser() auth: AuthContext) {
    return this.influencers.resubmit(auth.dbUser.id);
  }

  @Post('me/social-accounts')
  @Roles(Role.INFLUENCER)
  @Throttle(perMinute(20))
  addAccount(@CurrentUser() auth: AuthContext, @Body() dto: SocialAccountDto) {
    return this.influencers.addMyAccount(auth.dbUser.id, dto);
  }

  @Patch('me/social-accounts/:id')
  @Roles(Role.INFLUENCER)
  @Throttle(perMinute(20))
  updateAccount(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: UpdateSocialAccountDto) {
    return this.influencers.updateMyAccount(auth.dbUser.id, id, dto);
  }

  @Delete('me/social-accounts/:id')
  @Roles(Role.INFLUENCER)
  removeAccount(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.influencers.removeMyAccount(auth.dbUser.id, id);
  }

  @Get('me/referrals')
  @Roles(Role.INFLUENCER)
  @ApiOperation({ summary: 'My referral access, links and results' })
  myReferrals(@CurrentUser() auth: AuthContext) {
    return this.referrals.overviewFor(auth.dbUser.id);
  }

  @Post('me/referral-request')
  @Roles(Role.INFLUENCER)
  @UseGuards(ApprovedInfluencerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ask the organisers for referral links' })
  requestReferrals(@CurrentUser() auth: AuthContext, @Body() dto: ReferralRequestDto) {
    return this.referrals.request(auth.dbUser.id, dto.note);
  }

  @Post('me/referral-links')
  @Roles(Role.INFLUENCER)
  @UseGuards(ApprovedInfluencerGuard)
  @Throttle(perMinute(20))
  createLink(@CurrentUser() auth: AuthContext, @Body() dto: CreateReferralLinkDto) {
    return this.referrals.createMine(auth.dbUser.id, dto);
  }

  @Patch('me/referral-links/:id')
  @Roles(Role.INFLUENCER)
  @UseGuards(ApprovedInfluencerGuard)
  updateLink(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: UpdateReferralLinkDto) {
    return this.referrals.updateMine(auth.dbUser.id, id, dto);
  }

  @Delete('me/referral-links/:id')
  @Roles(Role.INFLUENCER)
  @UseGuards(ApprovedInfluencerGuard)
  @ApiOperation({ summary: 'Delete a link nobody has used' })
  deleteLink(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.referrals.deleteMine(auth.dbUser.id, id);
  }

  @Get('me/payout-details')
  @Roles(Role.INFLUENCER)
  @ApiOperation({ summary: 'Where I get paid (account number and PAN masked)' })
  payoutDetails(@CurrentUser() auth: AuthContext) {
    return this.payouts.myDetails(auth.dbUser.id);
  }

  @Put('me/payout-details')
  @Roles(Role.INFLUENCER)
  @Throttle(perMinute(10))
  @ApiOperation({ summary: 'Save my UPI ID or bank account, and PAN' })
  savePayoutDetails(@CurrentUser() auth: AuthContext, @Body() dto: SavePayoutDetailsDto) {
    return this.payouts.saveMyDetails(auth.dbUser.id, dto);
  }

  @Delete('me/payout-details')
  @Roles(Role.INFLUENCER)
  deletePayoutDetails(@CurrentUser() auth: AuthContext) {
    return this.payouts.deleteMyDetails(auth.dbUser.id);
  }

  @Get('me/payments')
  @Roles(Role.INFLUENCER)
  @ApiOperation({ summary: 'Payments the organisers made to me' })
  payments(@CurrentUser() auth: AuthContext) {
    return this.payouts.myPayments(auth.dbUser.id);
  }
}

@ApiTags('Referrals')
@Controller('referrals')
export class ReferralClicksController {
  constructor(private readonly referrals: ReferralsService) {}

  /** Called by the website when someone opens /r/CODE. */
  @Public()
  @Post('click')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record an opened referral link' })
  click(@Body() dto: ReferralClickDto) {
    return this.referrals.click(dto);
  }
}
