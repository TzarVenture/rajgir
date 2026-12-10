import { Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('me')
  @ApiOperation({ summary: 'List notifications for the signed-in user' })
  listMine(
    @CurrentUser() auth: AuthContext,
    @Query('category') category?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? Number.parseInt(limit, 10) : undefined;
    return this.notifications.listMine(auth.dbUser.id, {
      category,
      limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
    });
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all notifications as read for the signed-in user' })
  markAllRead(@CurrentUser() auth: AuthContext) {
    return this.notifications.markAllRead(auth.dbUser.id);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a single notification as read' })
  markRead(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.markRead(auth.dbUser.id, id);
  }

  @Get('admin-feed')
  @Roles(Role.SUPER_ADMIN, Role.ORGANIZER)
  @ApiOperation({ summary: 'List platform-wide notifications for Super Admin / Organizer' })
  listAdminFeed(@CurrentUser() auth: AuthContext, @Query('limit') limit?: string) {
    const parsedLimit = limit ? Number.parseInt(limit, 10) : undefined;
    return this.notifications.listAdminFeed(auth.dbUser.id, {
      limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
    });
  }

  @Patch('admin-feed/read-all')
  @Roles(Role.SUPER_ADMIN, Role.ORGANIZER)
  @ApiOperation({ summary: 'Mark all platform admin feed notifications as read' })
  markAdminFeedReadAll(@CurrentUser() auth: AuthContext) {
    return this.notifications.markAdminFeedReadAll(auth.dbUser.id);
  }
}
