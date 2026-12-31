import { BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseEnumPipe, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { AdminActor, AdminService, MAX_EVENT_IMAGE_BYTES } from './admin.service';
import { VolunteersService } from '../volunteers/volunteers.service';
import {
  APPEAL_TYPES,
  APPLICATION_TYPES,
  AppealType,
  ApplicationType,
  CreateAdminUserDto,
  CreateMediaDto,
  CreateNotificationDto,
  CreatePaymentDto,
  CreateSupportTicketDto,
  ApplicationDecisionDto,
  DecisionDto,
  ListQueryDto,
  MediaVisibilityDto,
  PaymentAnalyticsQueryDto,
  PaymentStatusDto,
  QuotaAppealDecisionDto,
  RunnerAppealDecisionDto,
  VolunteerAppealDecisionDto,
  SponsorSubmissionDecisionDto,
  UpdateAdminPermissionsDto,
  UpdateAdminUserDto,
  UpdateNotificationDto,
  UpdatePaymentDto,
  UpdateSupportTicketDto,
  UpsertCmsBlockDto,
  UpsertEventCategoryDto,
  UpsertSettingDto,
  UserStatusDto,
} from './dto/admin.dto';

/** Validates `:type` path segments against a fixed list (400 otherwise). */
const typeOf = <T extends readonly string[]>(values: T) =>
  new ParseEnumPipe(Object.fromEntries(values.map((v) => [v, v])), { exceptionFactory: () => new BadRequestException('Unknown type.') });

/** Record ids are UUIDs; anything else is a 400 instead of a database error. */
const uuid = new ParseUUIDPipe();

function actorOf(auth: AuthContext): AdminActor {
  return { id: auth.dbUser.id, email: auth.dbUser.email, role: auth.dbUser.role ?? Role.SUPER_ADMIN };
}

/**
 * Staff-only admin API. Authentication and the ORGANIZER / SUPER_ADMIN role check are applied by the
 * global guards; bodies are validated by the DTOs in ./dto/admin.dto.ts; ids must be UUIDs.
 */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly volunteers: VolunteersService,
  ) {}

  @Get('overview')
  @ApiOperation({ summary: 'Overall platform registration metrics (staff only)' })
  getOverview() {
    return this.adminService.getPlatformOverview();
  }

  @Get('users')
  @ApiOperation({ summary: 'List platform users with role, source, and status' })
  listUsers(@Query() query: ListQueryDto) {
    return this.adminService.listUsers(query.limit ?? 500);
  }

  @Post('users')
  @ApiOperation({ summary: 'Create a platform user (including staff/admin) with an active account' })
  createUser(@CurrentUser() auth: AuthContext, @Body() body: CreateAdminUserDto) {
    return this.adminService.createUser(body, actorOf(auth));
  }

  @Patch('users/:id')
  @ApiOperation({ summary: 'Update a user profile, role, or status' })
  updateUser(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: UpdateAdminUserDto) {
    return this.adminService.updateUser(id, body, actorOf(auth));
  }

  @Delete('users/:id')
  @ApiOperation({ summary: 'Delete a non-Super-Admin user account' })
  deleteUser(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.adminService.deleteUser(id, actorOf(auth));
  }

  @Patch('users/:id/status')
  @ApiOperation({ summary: 'Suspend or reactivate a user account' })
  setUserStatus(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: UserStatusDto) {
    return this.adminService.setUserStatus(id, body.status, actorOf(auth));
  }

  @Get('appeals/summary')
  @ApiOperation({ summary: 'Open items in every appeal queue (profiles, runner limit, community count, member limit, late entry)' })
  appealsSummary() {
    return this.adminService.appealsSummary();
  }

  @Get('sidebar-counts')
  @ApiOperation({ summary: 'Live pending/actionable counts for every admin sidebar section' })
  sidebarCounts() {
    return this.adminService.sidebarCounts();
  }

  @Get('quota-appeals')
  @ApiOperation({ summary: 'List all 50+ runner quota appeals from Teams, Corporates, and Schools' })
  listQuotaAppeals() {
    return this.adminService.listQuotaAppeals();
  }

  @Get('groups/:orgUserId/runners')
  @ApiOperation({ summary: 'List all runners registered by a Team, School, or Corporate account' })
  getGroupRunners(@Param('orgUserId', uuid) orgUserId: string) {
    return this.adminService.getGroupRunners(orgUserId);
  }

  @Patch('groups/:orgUserId/quota')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Directly update max runner quota for a Team, School, or Corporate account (no appeal required)' })
  updateGroupQuota(
    @CurrentUser() auth: AuthContext,
    @Param('orgUserId', uuid) orgUserId: string,
    @Body() body: { maxRunnerQuota: number },
  ) {
    return this.adminService.updateGroupQuota(orgUserId, Number(body?.maxRunnerQuota), actorOf(auth));
  }

  @Patch('groups/:orgUserId/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Suspend or reactivate a Team, School, or Corporate account' })
  updateGroupStatus(
    @CurrentUser() auth: AuthContext,
    @Param('orgUserId', uuid) orgUserId: string,
    @Body() body: { status: 'ACTIVE' | 'SUSPENDED'; reason?: string },
  ) {
    return this.adminService.updateGroupStatus(orgUserId, body?.status, body?.reason, actorOf(auth));
  }

  @Post('quota-appeals/:type/:id/review')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'type', enum: APPEAL_TYPES })
  @ApiOperation({ summary: 'Approve or reject a 50+ runner quota appeal' })
  reviewQuotaAppeal(
    @CurrentUser() auth: AuthContext,
    @Param('type', typeOf(APPEAL_TYPES)) type: AppealType,
    @Param('id', uuid) id: string,
    @Body() body: QuotaAppealDecisionDto,
  ) {
    return this.adminService.reviewQuotaAppeal(type, id, body.decision, body.approvedQuota, actorOf(auth));
  }

  @Get('volunteer-appeals')
  @ApiOperation({ summary: 'Volunteer re-appeals (rejected applications sent back for review), latest first' })
  listVolunteerAppeals() {
    return this.adminService.listVolunteerAppeals();
  }

  @Post('volunteer-appeals/:id/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve or reject a volunteer re-appeal (only while it is waiting)' })
  async reviewVolunteerAppeal(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: VolunteerAppealDecisionDto) {
    await this.adminService.assertOpenVolunteerAppeal(id);
    const approve = body.decision === 'approve';
    const updated = approve ? await this.volunteers.approve(id) : await this.volunteers.reject(id, body.note);
    await this.adminService.recordAuditLog(
      actorOf(auth),
      approve ? 'VOLUNTEER_APPEAL_APPROVED' : 'VOLUNTEER_APPEAL_REJECTED',
      'VOLUNTEER',
      `${approve ? 'Approved' : 'Rejected'} volunteer re-appeal${body.note?.trim() ? `: ${body.note.trim()}` : ''}`,
      id,
    );
    return updated;
  }

  @Get('runner-appeals')
  @ApiOperation({ summary: 'List all runner late-entry appeals for closed race categories' })
  listRunnerAppeals() {
    return this.adminService.listRunnerAppeals();
  }

  @Post('runner-appeals/:id/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve (with temporary personal window) or reject a runner late-entry appeal' })
  reviewRunnerAppeal(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: RunnerAppealDecisionDto) {
    return this.adminService.reviewRunnerAppeal(id, body.decision, body.hoursValid, body.note, actorOf(auth));
  }

  @Delete('runner-appeals/:id')
  @ApiOperation({ summary: 'Delete a runner late-entry appeal from history' })
  deleteRunnerAppeal(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.adminService.deleteRunnerAppeal(id, actorOf(auth));
  }

  @Get('sponsor-submissions')
  @ApiOperation({ summary: 'List all sponsor offers and giveaways for admin review' })
  listSponsorSubmissions() {
    return this.adminService.listSponsorSubmissions();
  }

  @Post('sponsor-offers/:id/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve, discuss, or reject a sponsor offer' })
  reviewSponsorOffer(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: SponsorSubmissionDecisionDto) {
    return this.adminService.reviewSponsorOffer(id, body.decision, body.note, actorOf(auth), body.version);
  }

  @Delete('sponsor-offers/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a sponsor offer' })
  deleteSponsorOffer(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.adminService.deleteSponsorOffer(id, actorOf(auth));
  }

  @Post('sponsor-giveaways/:id/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve, discuss, or reject a sponsor giveaway' })
  reviewSponsorGiveaway(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: SponsorSubmissionDecisionDto) {
    return this.adminService.reviewSponsorGiveaway(id, body.decision, body.note, body.isActive, actorOf(auth), body.version);
  }

  @Delete('sponsor-giveaways/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a sponsor giveaway' })
  deleteSponsorGiveaway(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.adminService.deleteSponsorGiveaway(id, actorOf(auth));
  }

  @Get('applications')
  @ApiOperation({ summary: 'List all Group and Partner applications' })
  listApplications() {
    return this.adminService.listApplications();
  }

  @Post('applications/:type/:id/review')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'type', enum: APPLICATION_TYPES })
  @ApiOperation({ summary: 'Approve or reject a Group or Partner application' })
  reviewApplication(
    @CurrentUser() auth: AuthContext,
    @Param('type', typeOf(APPLICATION_TYPES)) type: ApplicationType,
    @Param('id', uuid) id: string,
    @Body() body: ApplicationDecisionDto,
  ) {
    return this.adminService.reviewApplication(type, id, body.decision, actorOf(auth), body.note);
  }

  // Vendor verification, expo stalls and stall payments: see admin-vendors.controller.ts.

  @Get('events')
  @ApiOperation({ summary: 'List race categories and capacities' })
  listEvents() {
    return this.adminService.listEventCategories();
  }

  @Post('events/image')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_EVENT_IMAGE_BYTES, files: 1, fields: 0 } }))
  @ApiOperation({ summary: 'Upload a race category image (JPEG, PNG or WebP, up to 5 MB)' })
  uploadEventImage(@UploadedFile() file?: { buffer?: Buffer }) {
    return this.adminService.uploadEventImage(file);
  }

  @Post('events')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create or update a race category' })
  upsertEvent(@CurrentUser() auth: AuthContext, @Body() body: UpsertEventCategoryDto) {
    return this.adminService.upsertEventCategory(body, actorOf(auth));
  }

  @Delete('events/:id')
  @ApiOperation({ summary: 'Delete a race category' })
  deleteEvent(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.adminService.deleteEventCategory(id, actorOf(auth));
  }

  @Get('payments')
  @ApiOperation({ summary: 'List payment transactions' })
  listPayments(@Query() query: ListQueryDto) {
    return this.adminService.listPayments(query.limit ?? 100);
  }

  @Get('payments/analytics')
  @ApiOperation({
    summary: 'Payment analytics for a date range: totals with change vs the previous period, mean/median/mode, zero-filled daily/weekly/monthly series, source/method/status/category splits and exact registration revenue',
  })
  getPaymentAnalytics(@Query() query: PaymentAnalyticsQueryDto) {
    return this.adminService.getPaymentAnalytics(query);
  }

  @Post('payments')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Record a payment transaction (manual ledger)' })
  createPayment(@CurrentUser() auth: AuthContext, @Body() body: CreatePaymentDto) {
    return this.adminService.createPayment(body, actorOf(auth));
  }

  @Patch('payments/:id/status')
  @ApiOperation({ summary: 'Update payment status (CAPTURED / PENDING / REFUNDED)' })
  updatePaymentStatus(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: PaymentStatusDto) {
    return this.adminService.updatePaymentStatus(id, body.status, actorOf(auth));
  }

  @Patch('payments/:id')
  @ApiOperation({ summary: 'Edit a manual payment entry (audited)' })
  updatePayment(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: UpdatePaymentDto) {
    return this.adminService.updatePayment(id, body, actorOf(auth));
  }

  @Delete('payments/:id')
  @ApiOperation({ summary: 'Delete a manual payment entry (audited snapshot retained)' })
  deletePayment(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.adminService.deletePayment(id, actorOf(auth));
  }

  @Get('media')
  @ApiOperation({ summary: 'List media assets' })
  listMedia() {
    return this.adminService.listMediaAssets();
  }

  @Post('media')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add a media asset' })
  createMedia(@CurrentUser() auth: AuthContext, @Body() body: CreateMediaDto) {
    return this.adminService.createMediaAsset(body, actorOf(auth));
  }

  @Patch('media/:id')
  @ApiOperation({ summary: 'Publish or unpublish a media asset' })
  toggleMedia(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: MediaVisibilityDto) {
    return this.adminService.toggleMediaAsset(id, body.isPublished, actorOf(auth));
  }

  @Delete('media/:id')
  @ApiOperation({ summary: 'Delete a legacy media asset (audited)' })
  deleteMedia(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.adminService.deleteMediaAsset(id, actorOf(auth));
  }

  @Get('cms')
  @ApiOperation({ summary: 'List CMS content blocks' })
  listCms() {
    return this.adminService.listCmsBlocks();
  }

  @Post('cms')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create or update a CMS block (matched by slug)' })
  upsertCms(@CurrentUser() auth: AuthContext, @Body() body: UpsertCmsBlockDto) {
    return this.adminService.upsertCmsBlock(body, actorOf(auth));
  }

  @Delete('cms/:id')
  @ApiOperation({ summary: 'Delete a CMS content block (audited)' })
  deleteCms(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.adminService.deleteCmsBlock(id, actorOf(auth));
  }

  @Get('notifications')
  @ApiOperation({ summary: 'List notification campaigns' })
  listNotifications() {
    return this.adminService.listNotificationCampaigns();
  }

  @Post('notifications')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create and optionally send a notification campaign' })
  createNotification(@CurrentUser() auth: AuthContext, @Body() body: CreateNotificationDto) {
    return this.adminService.createNotificationCampaign(body, actorOf(auth));
  }

  @Post('notifications/:id/send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send an existing notification campaign to its audience' })
  sendNotification(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.sendNotificationCampaign(id, actorOf(auth));
  }

  @Patch('notifications/:id')
  @ApiOperation({ summary: 'Edit a draft notification campaign (already-sent campaigns refused)' })
  updateNotification(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: UpdateNotificationDto) {
    return this.adminService.updateNotificationCampaign(id, body, actorOf(auth));
  }

  @Delete('notifications/:id')
  @ApiOperation({ summary: 'Delete a notification campaign (audited)' })
  deleteNotification(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.adminService.deleteNotificationCampaign(id, actorOf(auth));
  }

  @Get('support')
  @ApiOperation({ summary: 'List support tickets' })
  listSupport() {
    return this.adminService.listSupportTickets();
  }

  @Post('support')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a support ticket' })
  createSupport(@CurrentUser() auth: AuthContext, @Body() body: CreateSupportTicketDto) {
    return this.adminService.createSupportTicket(body, actorOf(auth));
  }

  @Patch('support/:id')
  @ApiOperation({ summary: 'Update support ticket status/assignment (only the fields sent)' })
  updateSupport(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: UpdateSupportTicketDto) {
    return this.adminService.updateSupportTicket(id, body, actorOf(auth));
  }

  @Delete('support/:id')
  @ApiOperation({ summary: 'Delete a support ticket (audited)' })
  deleteSupport(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.adminService.deleteSupportTicket(id, actorOf(auth));
  }

  @Get('permissions')
  @ApiOperation({ summary: 'List admin profiles and their permission flags' })
  listPermissions() {
    return this.adminService.listAdminProfiles();
  }

  @Patch('permissions/:id')
  @ApiOperation({ summary: 'Update admin permission flags' })
  updatePermissions(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: UpdateAdminPermissionsDto) {
    return this.adminService.updateAdminPermissions(id, body, actorOf(auth));
  }

  @Get('audit-logs')
  @ApiOperation({ summary: 'List admin audit logs' })
  listAuditLogs(@Query() query: ListQueryDto) {
    return this.adminService.listAuditLogs(query.limit ?? 100);
  }

  @Get('settings')
  @ApiOperation({ summary: 'List platform settings' })
  listSettings() {
    return this.adminService.listSettings();
  }

  @Post('settings')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create or update a platform setting (matched by key)' })
  upsertSetting(@CurrentUser() auth: AuthContext, @Body() body: UpsertSettingDto) {
    return this.adminService.upsertSetting(body, actorOf(auth));
  }

  @Delete('settings/:key')
  @ApiOperation({ summary: 'Delete a platform setting (reverts to code default, audited)' })
  deleteSetting(@CurrentUser() auth: AuthContext, @Param('key') key: string) {
    return this.adminService.deleteSetting(key, actorOf(auth));
  }
}
