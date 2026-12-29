import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { AdminActor } from './admin.service';
import { SaveRaceRouteDto } from './dto/race-route.dto';
import { RaceRoutesService } from './race-routes.service';

const uuid = new ParseUUIDPipe();

function actorOf(auth: AuthContext): AdminActor {
  return { id: auth.dbUser.id, email: auth.dbUser.email, role: auth.dbUser.role ?? Role.SUPER_ADMIN };
}

/** Staff-only: the course map of each race category (GPX route + water, medical and other points). */
@ApiTags('Admin — Race routes')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('admin/events')
export class AdminRaceRoutesController {
  constructor(private readonly routes: RaceRoutesService) {}

  @Get(':id/route')
  @ApiOperation({ summary: "A race category's course route and points" })
  get(@Param('id', uuid) id: string) {
    return this.routes.get(id);
  }

  @Put(':id/route')
  @ApiOperation({ summary: 'Upload a course route (from a GPX file) and/or replace its points' })
  save(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: SaveRaceRouteDto) {
    return this.routes.save(id, body, actorOf(auth));
  }

  @Delete(':id/route')
  @ApiOperation({ summary: 'Remove the course route (the website shows the fallback image)' })
  remove(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.routes.remove(id, actorOf(auth));
  }
}
