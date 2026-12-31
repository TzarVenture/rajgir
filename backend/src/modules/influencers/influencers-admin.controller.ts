import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import type { AdminActor } from '../admin/admin.service';
import { ListQueryDto } from '../admin/dto/admin.dto';
import {
  AdminCreateInfluencerDto,
  AdminReferralAccessDto,
  AdminUpdateInfluencerDto,
  AdminUpdateSocialAccountDto,
  CreateReferralLinkDto,
  ReviewInfluencerDto,
  SocialAccountDto,
  UpdateReferralLinkDto,
} from './dto/create-influencer.dto';
import { CancelPaymentDto, RecordPaymentDto, UpdatePaymentDto } from './dto/payout.dto';
import { InfluencersAdminService } from './influencers-admin.service';

const uuid = new ParseUUIDPipe();

function actorOf(auth: AuthContext): AdminActor {
  return { id: auth.dbUser.id, email: auth.dbUser.email ?? '', role: auth.dbUser.role ?? Role.SUPER_ADMIN };
}

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('admin/influencers')
export class InfluencersAdminController {
  constructor(private readonly service: InfluencersAdminService) {}

  @Get()
  @ApiOperation({ summary: 'Influencers with social accounts and referral totals' })
  list(@Query() query: ListQueryDto) {
    return this.service.list(query.limit ?? 500);
  }

  @Post()
  @ApiOperation({ summary: 'Add an influencer with a login (starts approved)' })
  create(@CurrentUser() auth: AuthContext, @Body() dto: AdminCreateInfluencerDto) {
    return this.service.create(dto, actorOf(auth));
  }

  @Patch('referral-links/:linkId')
  updateLink(@CurrentUser() auth: AuthContext, @Param('linkId', uuid) linkId: string, @Body() dto: UpdateReferralLinkDto) {
    return this.service.updateLink(linkId, dto, actorOf(auth));
  }

  @Delete('referral-links/:linkId')
  @ApiOperation({ summary: 'Delete a link nobody has used' })
  deleteLink(@CurrentUser() auth: AuthContext, @Param('linkId', uuid) linkId: string) {
    return this.service.deleteLink(linkId, actorOf(auth));
  }

  @Get(':id')
  detail(@Param('id', uuid) id: string) {
    return this.service.detail(id);
  }

  @Patch(':id')
  update(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: AdminUpdateInfluencerDto) {
    return this.service.update(id, dto, actorOf(auth));
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove an influencer (history kept, can be restored)' })
  remove(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.service.remove(id, actorOf(auth));
  }

  @Post(':id/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve, reject, suspend or restore' })
  review(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: ReviewInfluencerDto) {
    return this.service.review(id, dto, actorOf(auth));
  }

  @Post(':id/social-accounts')
  addAccount(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: SocialAccountDto) {
    return this.service.addAccount(id, dto, actorOf(auth));
  }

  @Patch(':id/social-accounts/:accountId')
  updateAccount(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Param('accountId', uuid) accountId: string, @Body() dto: AdminUpdateSocialAccountDto) {
    return this.service.updateAccount(id, accountId, dto, actorOf(auth));
  }

  @Delete(':id/social-accounts/:accountId')
  removeAccount(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Param('accountId', uuid) accountId: string) {
    return this.service.removeAccount(id, accountId, actorOf(auth));
  }

  @Post(':id/social-accounts/:accountId/refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Fetch the YouTube numbers again' })
  refreshAccount(@Param('id', uuid) id: string, @Param('accountId', uuid) accountId: string) {
    return this.service.refreshAccount(id, accountId);
  }

  @Patch(':id/referral-access')
  setReferralAccess(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: AdminReferralAccessDto) {
    return this.service.setReferralAccess(id, dto, actorOf(auth));
  }

  @Post(':id/referral-links')
  createLink(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: CreateReferralLinkDto) {
    return this.service.createLink(id, dto, actorOf(auth));
  }

  @Post(':id/payments')
  @ApiOperation({ summary: 'Record a payment already sent by UPI or bank transfer' })
  recordPayment(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: RecordPaymentDto) {
    return this.service.recordPayment(id, dto, actorOf(auth));
  }

  @Patch(':id/payments/:paymentId')
  @ApiOperation({ summary: 'Correct a recorded payment' })
  updatePayment(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Param('paymentId', uuid) paymentId: string, @Body() dto: UpdatePaymentDto) {
    return this.service.updatePayment(id, paymentId, dto, actorOf(auth));
  }

  @Post(':id/payments/:paymentId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a payment recorded by mistake (stays in the history)' })
  cancelPayment(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Param('paymentId', uuid) paymentId: string, @Body() dto: CancelPaymentDto) {
    return this.service.cancelPayment(id, paymentId, dto, actorOf(auth));
  }

  @Get(':id/signups')
  @ApiOperation({ summary: 'People who signed up through this influencer' })
  signups(@Param('id', uuid) id: string) {
    return this.service.signups(id);
  }
}
