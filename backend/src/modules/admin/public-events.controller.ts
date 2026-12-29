import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { AdminService } from './admin.service';
import { RaceRoutesService } from './race-routes.service';

/** Public read-only race categories for the homepage and registration flow. */
@ApiTags('Events')
@Controller('events')
export class PublicEventsController {
  constructor(
    private readonly adminService: AdminService,
    private readonly routes: RaceRoutesService,
  ) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'List active race categories configured by event organizers' })
  listActive() {
    return this.adminService.listPublicEventCategories();
  }

  @Get('routes')
  @Public()
  @ApiOperation({ summary: 'Course maps of the open races: route, mapped distance, course type, points and a Google Maps link' })
  routeMaps() {
    return this.routes.publicRoutes();
  }
}
