import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { contentActor } from '../content/content-audit';
import { ListFeedReportsQueryDto, ResolveFeedReportDto } from './dto/feed-report.dto';
import { FeedReportsService } from './feed-reports.service';

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('admin/feed-reports')
export class FeedReportsController {
  constructor(private readonly reports: FeedReportsService) {}

  @Get()
  @ApiOperation({ summary: 'Reported feed posts, newest first' })
  list(@Query() query: ListFeedReportsQueryDto) {
    return this.reports.list(query.status, query.page);
  }

  @Patch(':id/resolve')
  @ApiOperation({ summary: 'Remove the post or keep it (audited)' })
  resolve(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResolveFeedReportDto) {
    return this.reports.resolve(contentActor(auth), id, dto.action);
  }
}
