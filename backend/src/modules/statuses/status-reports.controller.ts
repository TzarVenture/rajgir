import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { contentActor } from '../content/content-audit';
import { ListStatusReportsQueryDto, ResolveStatusReportDto } from './dto/statuses.dto';
import { StatusReportsService } from './status-reports.service';

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('admin/status-reports')
export class StatusReportsController {
  constructor(private readonly reports: StatusReportsService) {}

  @Get()
  @ApiOperation({ summary: 'Reported runner statuses, newest first' })
  list(@Query() query: ListStatusReportsQueryDto) {
    return this.reports.list(query.status, query.page);
  }

  @Patch(':id/resolve')
  @ApiOperation({ summary: 'Remove the status or keep it (audited)' })
  resolve(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResolveStatusReportDto) {
    return this.reports.resolve(contentActor(auth), id, dto.action);
  }
}
