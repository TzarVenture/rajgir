import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { CommunitiesService } from './communities.service';
import { CommunityQueryDto, CreateCommunityDto, JoinRequestDto, UpdateCommunityDto } from './dto/community.dto';

/** Club communities: create (team captains), browse, request to join, and approve or reject requests (owner). */
@ApiTags('Communities')
@ApiBearerAuth()
@Controller('communities')
export class CommunitiesController {
  constructor(private readonly communities: CommunitiesService) {}

  @Post()
  @Roles(Role.TEAM_CAPTAIN)
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create my club community (one per team captain) with its group chat' })
  create(@CurrentUser() auth: AuthContext, @Body() dto: CreateCommunityDto) {
    return this.communities.create(auth.dbUser.id, dto);
  }

  @Get()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Browse communities (basic info and my status; never chat messages)' })
  list(@CurrentUser() auth: AuthContext, @Query() query: CommunityQueryDto) {
    return this.communities.list(auth.dbUser.id, query.q);
  }

  @Get('mine')
  @ApiOperation({ summary: 'The communities I own or belong to' })
  mine(@CurrentUser() auth: AuthContext) {
    return this.communities.mine(auth.dbUser.id);
  }

  @Post('join-requests/:requestId/approve')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner: approve a join request (adds the person to the community and its chat)' })
  approve(@CurrentUser() auth: AuthContext, @Param('requestId', ParseUUIDPipe) requestId: string) {
    return this.communities.decide(auth.dbUser.id, requestId, true);
  }

  @Post('join-requests/:requestId/reject')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner: reject a join request' })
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
  @ApiOperation({ summary: 'Owner: everyone in my community' })
  members(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.communities.members(auth.dbUser.id, id);
  }

  @Delete(':id/members/:userId')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner: remove a member from my community and its chat' })
  removeMember(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.communities.removeMember(auth.dbUser.id, id, userId);
  }

  @Patch(':id')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner: edit my community (the group chat name follows)' })
  update(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCommunityDto) {
    return this.communities.update(auth.dbUser.id, id, dto);
  }

  @Delete(':id')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner: delete my community, its group chat and messages' })
  remove(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.communities.remove(auth.dbUser.id, id);
  }

  @Get(':id/join-requests')
  @ApiOperation({ summary: 'Owner: open join requests for my community' })
  requests(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.communities.listRequests(auth.dbUser.id, id);
  }
}
