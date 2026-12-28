import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { ListArrivalsQueryDto, MarkArrivalDto, ResolveMapsLinkDto, RunnerCheckInDto, UpdateArrivalDto } from './dto/race-day.dto';
import { RaceDayActor, RaceDayService } from './race-day.service';

const actorOf = (auth: AuthContext): RaceDayActor => ({ id: auth.dbUser.id, email: auth.dbUser.email, role: String(auth.dbUser.role ?? Role.SUPER_ADMIN) });

/** Race day for runners: where their race starts, and checking in there by GPS. Any signed-in account; only its own paid entries. */
@ApiTags('Race day')
@ApiBearerAuth()
@Controller('race-day')
export class RaceDayController {
  constructor(private readonly raceDay: RaceDayService) {}

  @Get('me')
  @ApiOperation({ summary: "The runner's paid races: race location, Maps link, check-in window and arrival" })
  mine(@CurrentUser() auth: AuthContext) {
    return this.raceDay.myRaceDay(auth.dbUser.id);
  }

  @Post('me/check-in')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 12 } })
  @ApiOperation({ summary: 'Check in at the race location with the phone position (ARRIVED, ALREADY, TOO_FAR or IMPRECISE)' })
  checkIn(@CurrentUser() auth: AuthContext, @Body() dto: RunnerCheckInDto) {
    return this.raceDay.checkIn(auth.dbUser.id, dto);
  }
}

/** Runner arrivals per race and the Google Maps link reader used when editing a race's location. SUPER_ADMIN only. */
@ApiTags('Race day (staff)')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('admin/race-day')
export class AdminRaceDayController {
  constructor(private readonly raceDay: RaceDayService) {}

  @Post('resolve-link')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ summary: 'Latitude and longitude from a Google Maps link (short links are followed) or "lat, lng" text' })
  resolveLink(@Body() dto: ResolveMapsLinkDto) {
    return this.raceDay.resolveMapsLink(dto.link);
  }

  @Get('arrivals')
  @ApiOperation({ summary: 'Paid runners with arrival status, filterable by race and status, plus per-race totals' })
  arrivals(@Query() query: ListArrivalsQueryDto) {
    return this.raceDay.listArrivals(query);
  }

  @Post('arrivals')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Mark a runner as arrived (staff)' })
  markArrival(@CurrentUser() auth: AuthContext, @Body() dto: MarkArrivalDto) {
    return this.raceDay.markArrival(dto, actorOf(auth));
  }

  @Patch('arrivals/:id')
  updateArrival(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateArrivalDto) {
    return this.raceDay.updateArrivalNote(id, dto.note, actorOf(auth));
  }

  @Delete('arrivals/:id')
  @ApiOperation({ summary: 'Undo an arrival recorded by mistake' })
  removeArrival(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.raceDay.removeArrival(id, actorOf(auth));
  }
}
