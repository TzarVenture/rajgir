import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  AddManagedRunnerDto,
  BulkAddManagedRunnersDto,
  CreateSponsorGiveawayDto,
  CreateSponsorOfferDto,
  SubmitQuotaAppealDto,
  UpdateGroupProfileDto,
  UpdateManagedRunnerDto,
  UpdatePartnerProfileDto,
  UpdateSponsorGiveawayDto,
  UpdateSponsorOfferDto,
} from './dto/group-ops.dto';
import { GroupOpsService } from './group-ops.service';

/** Rejects ids that are not UUIDs with a 400 before they reach the database. */
const uuid = new ParseUUIDPipe();

@ApiTags('Group & Partner Operations')
@ApiBearerAuth()
@Controller()
export class GroupOpsController {
  constructor(private readonly groupOps: GroupOpsService) {}

  @Get('groups/dashboard')
  @ApiOperation({ summary: 'Group dashboard: profile, 50-runner quota usage, appeal status, and roster' })
  getGroupDashboard(@CurrentUser() auth: AuthContext) {
    return this.groupOps.getGroupDashboard(auth.dbUser.id);
  }

  @Post('groups/runners')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add a single managed runner (manual entry, skips auth, enforces quota)' })
  addOneRunner(@CurrentUser() auth: AuthContext, @Body() dto: AddManagedRunnerDto) {
    return this.groupOps.addManagedRunners(auth.dbUser.id, [dto]);
  }

  @Post('groups/runners/bulk')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Bulk add managed runners from CSV/Excel (creates auth logins, enforces quota)' })
  addBulkRunners(@CurrentUser() auth: AuthContext, @Body() dto: BulkAddManagedRunnersDto) {
    return this.groupOps.addManagedRunners(auth.dbUser.id, dto.runners);
  }

  @Patch('groups/runners/:runnerUserId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a managed runner owned by this organization' })
  updateOneRunner(
    @CurrentUser() auth: AuthContext,
    @Param('runnerUserId', uuid) runnerUserId: string,
    @Body() dto: UpdateManagedRunnerDto,
  ) {
    return this.groupOps.updateManagedRunner(auth.dbUser.id, runnerUserId, dto);
  }

  @Delete('groups/runners/:runnerUserId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a managed runner owned by this organization (blocked after bib/kit issue)' })
  deleteOneRunner(@CurrentUser() auth: AuthContext, @Param('runnerUserId', uuid) runnerUserId: string) {
    return this.groupOps.deleteManagedRunner(auth.dbUser.id, runnerUserId);
  }

  @Post('groups/quota-appeal')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Submit an appeal to Admin to raise the 50-runner quota' })
  submitQuotaAppeal(@CurrentUser() auth: AuthContext, @Body() dto: SubmitQuotaAppealDto) {
    return this.groupOps.submitQuotaAppeal(auth.dbUser.id, dto);
  }

  @Patch('groups/profile')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update Team, Corporate, or School profile & coordinator contact' })
  updateGroupProfile(@CurrentUser() auth: AuthContext, @Body() dto: UpdateGroupProfileDto) {
    return this.groupOps.updateGroupProfile(auth.dbUser.id, dto);
  }

  @Get('partners/dashboard')
  @ApiOperation({ summary: 'Partner dashboard: profile and status for Sponsor, Vendor, or Tourism' })
  getPartnerDashboard(@CurrentUser() auth: AuthContext) {
    return this.groupOps.getPartnerDashboard(auth.dbUser.id);
  }

  @Patch('partners/profile')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update Sponsor, Vendor, or Tourism profile & partner contact' })
  updatePartnerProfile(@CurrentUser() auth: AuthContext, @Body() dto: UpdatePartnerProfileDto) {
    return this.groupOps.updatePartnerProfile(auth.dbUser.id, dto);
  }

  @Get('partners/sponsor/submissions')
  @ApiOperation({ summary: 'List this sponsor’s offers and giveaways' })
  listSponsorSubmissions(@CurrentUser() auth: AuthContext) {
    return this.groupOps.listSponsorSubmissions(auth.dbUser.id);
  }

  @Post('partners/sponsor/offers')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a sponsorship offer/appeal for Admin review' })
  createSponsorOffer(@CurrentUser() auth: AuthContext, @Body() dto: CreateSponsorOfferDto) {
    return this.groupOps.createSponsorOffer(auth.dbUser.id, dto);
  }

  @Patch('partners/sponsor/offers/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a pending/rejected sponsorship offer' })
  updateSponsorOffer(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: UpdateSponsorOfferDto) {
    return this.groupOps.updateSponsorOffer(auth.dbUser.id, id, dto);
  }

  @Delete('partners/sponsor/offers/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a pending/rejected sponsorship offer' })
  deleteSponsorOffer(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.groupOps.deleteSponsorOffer(auth.dbUser.id, id);
  }

  @Post('partners/sponsor/giveaways')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a sponsor giveaway for Admin approval' })
  createSponsorGiveaway(@CurrentUser() auth: AuthContext, @Body() dto: CreateSponsorGiveawayDto) {
    return this.groupOps.createSponsorGiveaway(auth.dbUser.id, dto);
  }

  @Patch('partners/sponsor/giveaways/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a pending/rejected giveaway or toggle active status' })
  updateSponsorGiveaway(
    @CurrentUser() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateSponsorGiveawayDto,
  ) {
    return this.groupOps.updateSponsorGiveaway(auth.dbUser.id, id, dto);
  }

  @Delete('partners/sponsor/giveaways/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a pending/rejected sponsor giveaway' })
  deleteSponsorGiveaway(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.groupOps.deleteSponsorGiveaway(auth.dbUser.id, id);
  }
}
