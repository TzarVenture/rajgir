import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { AdminService } from './admin.service';

/** Public read-only race categories for the homepage and registration flow. */
@ApiTags('Events')
@Controller('events')
export class PublicEventsController {
  constructor(private readonly adminService: AdminService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'List active race categories configured by event organizers' })
  listActive() {
    return this.adminService.listPublicEventCategories();
  }
}
