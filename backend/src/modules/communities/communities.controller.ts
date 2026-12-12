import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { CommunitiesService } from './communities.service';
import {
  AddCommunityMembersDto,
  CommunityQueryDto,
  CommunityQuotaAppealDto,
  CreateCommunityDto,
  JoinRequestDto,
  LimitAppealDto,
  SetMemberRoleDto,
  UpdateCommunityDto,
} from './dto/community.dto';

const ORGANISERS = [Role.TEAM_CAPTAIN, Role.SCHOOL_COORDINATOR, Role.CORPORATE_MANAGER] as const;

/** Communities: create (team captains, approved schools and companies), browse, request to join, and manage (owner). */
@ApiTags('Communities')
@ApiBearerAuth()
@Controller('communities')
export class CommunitiesController {
  constructor(private readonly communities: CommunitiesService) {}

  @Post()
  @Roles(...ORGANISERS)
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create a club, school, or corporate community (5 per organiser unless raised) with picked roster runners and a group chat' })
  create(@CurrentUser() auth: AuthContext, @Body() dto: CreateCommunityDto) {
    return this.communities.create(auth.dbUser.id, dto);
  }

  @Get()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Browse public communities and my own, one page at a time (never chat messages)' })
  list(@CurrentUser() auth: AuthContext, @Query() query: CommunityQueryDto) {
    return this.communities.list(auth.dbUser.id, query.q, query.page);
  }

  @Get('mine')
  @ApiOperation({ summary: 'The communities I own or belong to' })
  mine(@CurrentUser() auth: AuthContext) {
    return this.communities.mine(auth.dbUser.id);
  }

  @Get('roster')
  @Roles(...ORGANISERS)
  @ApiOperation({ summary: 'Organiser: my registered runners, for the member picker when creating a community' })
  roster(@CurrentUser() auth: AuthContext) {
    return this.communities.roster(auth.dbUser.id);
  }

  @Get('quota')
  @Roles(...ORGANISERS)
  @ApiOperation({ summary: 'Organiser: how many communities I may own, how many I have, and my request for more' })
  quota(@CurrentUser() auth: AuthContext) {
    return this.communities.quota(auth.dbUser.id);
  }

  @Post('quota/appeal')
  @Roles(...ORGANISERS)
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Organiser: ask the organisers to let me own more communities (one open request at a time)' })
  requestQuota(@CurrentUser() auth: AuthContext, @Body() dto: CommunityQuotaAppealDto) {
    return this.communities.requestQuotaIncrease(auth.dbUser.id, dto.requested, dto.reason);
  }

  @Patch('quota/appeal')
  @Roles(...ORGANISERS)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Organiser: change my open request for more communities' })
  updateQuotaAppeal(@CurrentUser() auth: AuthContext, @Body() dto: CommunityQuotaAppealDto) {
    return this.communities.updateQuotaAppeal(auth.dbUser.id, dto.requested, dto.reason);
  }

  @Delete('quota/appeal')
  @Roles(...ORGANISERS)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Organiser: withdraw my open request for more communities' })
  withdrawQuotaAppeal(@CurrentUser() auth: AuthContext) {
    return this.communities.withdrawQuotaAppeal(auth.dbUser.id);
  }

  @Get(':id')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Community info page: members see everything; a public, active community is visible to anyone signed in' })
  detail(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.communities.detail(auth.dbUser.id, id);
  }

  @Post('join-requests/:requestId/approve')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner or admin: approve a join request (adds the person to the community and its chat)' })
  approve(@CurrentUser() auth: AuthContext, @Param('requestId', ParseUUIDPipe) requestId: string) {
    return this.communities.decide(auth.dbUser.id, requestId, true);
  }

  @Post('join-requests/:requestId/reject')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner or admin: reject a join request' })
  reject(@CurrentUser() auth: AuthContext, @Param('requestId', ParseUUIDPipe) requestId: string) {
    return this.communities.decide(auth.dbUser.id, requestId, false);
  }

  @Post(':id/join-requests')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Ask to join a community (optional short note)' })
  requestJoin(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: JoinRequestDto) {
    return this.communities.requestJoin(auth.dbUser.id, id, dto.note);
  }

  @Post(':id/leave')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Leave a community I am a member of (the owner deletes it instead)' })
  leave(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.communities.leave(auth.dbUser.id, id);
  }

  @Get(':id/members')
  @ApiOperation({ summary: 'Members: everyone in the community (members only)' })
  members(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.communities.members(auth.dbUser.id, id);
  }

  @Get(':id/eligible-runners')
  @ApiOperation({ summary: 'Owner: registered runners in my roster who can be added to this community' })
  eligibleRunners(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.communities.eligibleRunners(auth.dbUser.id, id);
  }

  @Post(':id/members')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner: add selected registered runners from my own roster to the community' })
  addMembers(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddCommunityMembersDto,
  ) {
    return this.communities.addManagedRunners(auth.dbUser.id, id, dto.userIds);
  }

  @Patch(':id/members/:userId')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner: make a member an admin, or dismiss an admin' })
  setMemberRole(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: SetMemberRoleDto,
  ) {
    return this.communities.setMemberRole(auth.dbUser.id, id, userId, dto.role);
  }

  @Delete(':id/members/:userId')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner or admin: remove a member (only the owner removes admins)' })
  removeMember(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.communities.removeMember(auth.dbUser.id, id, userId);
  }

  @Post(':id/limit-appeal')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner: ask the organisers to raise the member limit (one open appeal at a time)' })
  limitAppeal(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LimitAppealDto) {
    return this.communities.requestLimitIncrease(auth.dbUser.id, id, dto.requestedLimit, dto.reason);
  }

  @Patch(':id/limit-appeal')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner: change my open request for a higher member limit' })
  updateLimitAppeal(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LimitAppealDto) {
    return this.communities.updateLimitAppeal(auth.dbUser.id, id, dto.requestedLimit, dto.reason);
  }

  @Delete(':id/limit-appeal')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner: withdraw my open request for a higher member limit' })
  withdrawLimitAppeal(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.communities.withdrawLimitAppeal(auth.dbUser.id, id);
  }

  @Patch(':id')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner or admin: edit the group info; owner only: visibility and who can send messages' })
  update(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCommunityDto) {
    return this.communities.update(auth.dbUser.id, id, dto);
  }

  @Delete(':id')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner: delete my community (its chat closes for everyone; messages are kept for moderation)' })
  remove(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.communities.remove(auth.dbUser.id, id);
  }

  @Get(':id/join-requests')
  @ApiOperation({ summary: 'Owner or admin: open join requests' })
  requests(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.communities.listRequests(auth.dbUser.id, id);
  }
}
