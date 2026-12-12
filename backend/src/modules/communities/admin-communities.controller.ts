import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { CommunitiesService, type CommunityAdminActor } from './communities.service';
import { AdminCommunitiesQueryDto, AdminQuotaAppealsQueryDto, ModerateCommunityDto, ReviewCommunityQuotaDto, ReviewLimitAppealDto } from './dto/community.dto';

const actorOf = (auth: AuthContext): CommunityAdminActor => ({ id: auth.dbUser.id, email: auth.dbUser.email, role: auth.dbUser.role });

/** Staff oversight of communities: list, limit appeals, freeze and delete. Authentication comes from the global guard. */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(Role.ORGANIZER, Role.SUPER_ADMIN)
@Controller('admin/communities')
export class AdminCommunitiesController {
  constructor(private readonly communities: CommunitiesService) {}

  @Get()
  @ApiOperation({ summary: 'All communities (public and private), filter by open limit appeals, frozen or deleted' })
  list(@Query() query: AdminCommunitiesQueryDto) {
    return this.communities.adminList(query);
  }

  @Get('quota-appeals')
  @ApiOperation({ summary: 'Requests from teams, schools and companies to own more than 5 communities' })
  quotaAppeals(@Query() query: AdminQuotaAppealsQueryDto) {
    return this.communities.adminQuotaAppeals(query.status ?? 'pending');
  }

  @Post('quota-appeals/:userId/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve (optionally a different number) or reject a request to own more communities' })
  reviewQuotaAppeal(@CurrentUser() auth: AuthContext, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: ReviewCommunityQuotaDto) {
    return this.communities.reviewQuotaAppeal(userId, dto.decision, dto.approvedLimit, dto.note, actorOf(auth));
  }

  @Post(':id/limit-appeal/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve (optionally a different limit) or reject a request for a higher member limit' })
  reviewLimitAppeal(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewLimitAppealDto) {
    return this.communities.reviewLimitAppeal(id, dto.decision, dto.approvedLimit, actorOf(auth), dto.note);
  }

  @Post(':id/freeze')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Freeze: hidden from Discover, no joins, read-only group chat' })
  freeze(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerateCommunityDto) {
    return this.communities.setFrozen(id, true, dto.reason, actorOf(auth));
  }

  @Post(':id/unfreeze')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Lift a freeze' })
  unfreeze(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.communities.setFrozen(id, false, undefined, actorOf(auth));
  }

  @Post(':id/delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a community (soft: the chat closes, messages are kept for moderation)' })
  remove(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerateCommunityDto) {
    return this.communities.adminDelete(id, dto.reason, actorOf(auth));
  }
}
