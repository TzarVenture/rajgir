import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { ChatReportsService } from './chat-reports.service';
import { ListChatReportsQueryDto, ResolveChatReportDto } from './dto/chat-report.dto';

/** Staff-only moderation of reported chats. Authentication and the role check come from the global guards. */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('admin/chat-reports')
export class ChatReportsController {
  constructor(private readonly reports: ChatReportsService) {}

  @Get()
  @ApiOperation({ summary: 'Chat reports, newest first (filter by status)' })
  list(@Query() query: ListChatReportsQueryDto) {
    return this.reports.list(query.status, query.page, query.limit);
  }

  @Patch(':id/resolve')
  @ApiOperation({ summary: 'Record a decision on a report, optionally suspending the reported account' })
  resolve(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResolveChatReportDto) {
    return this.reports.resolve({ id: auth.dbUser.id, email: auth.dbUser.email, role: auth.dbUser.role ?? Role.SUPER_ADMIN }, id, dto);
  }

  @Delete('messages/:id')
  @ApiOperation({ summary: 'Delete an abusive or spam chat message directly (audited)' })
  deleteMessage(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.reports.deleteMessage({ id: auth.dbUser.id, email: auth.dbUser.email, role: auth.dbUser.role ?? Role.SUPER_ADMIN }, id);
  }
}
