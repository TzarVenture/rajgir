import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { Public } from '../../common/decorators/public.decorator';
import { VolunteersService } from './volunteers.service';
import { CreateVolunteerDto, RegisterVolunteerWithAccountDto } from './dto/create-volunteer.dto';
import {
  AnnounceDto,
  BulkShiftDto,
  CancelShiftDto,
  ChecklistItemDto,
  CreateIncidentDto,
  CreateShiftDto,
  DeclineShiftDto,
  DutyStatusDto,
  GeoDto,
  ReappealVolunteerDto,
  StaffAttendanceDto,
  StaffCheckInDto,
  StaffUpdateVolunteerDto,
  StaffVolunteerMessageDto,
  StationDto,
  UpdateIncidentDto,
  UpdateMyVolunteerDto,
  UpdateShiftDto,
  UpdateStationDto,
  VolunteerDecisionDto,
  VolunteerListQueryDto,
  VolunteerMessageDto,
  WithdrawVolunteerDto,
} from './dto/volunteer-ops.dto';
import { VolunteerOpsService, VolunteerStaffActor } from './volunteer-ops.service';

const actorOf = (auth: AuthContext): VolunteerStaffActor => ({ id: auth.dbUser.id, email: auth.dbUser.email, role: auth.dbUser.role ?? Role.SUPER_ADMIN });
const uuid = new ParseUUIDPipe();

@ApiTags('Volunteers')
@ApiBearerAuth()
@Controller('volunteers')
export class VolunteersController {
  constructor(
    private readonly volunteersService: VolunteersService,
    private readonly ops: VolunteerOpsService,
  ) {}

  @Public()
  @Post('register-with-account')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Atomically create account and register as a volunteer' })
  registerWithAccount(@Body() dto: RegisterVolunteerWithAccountDto) {
    return this.volunteersService.registerVolunteerWithAccount(dto);
  }

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register the signed-in user as a volunteer' })
  registerVolunteer(@CurrentUser() auth: AuthContext, @Body() dto: CreateVolunteerDto) {
    return this.volunteersService.registerVolunteer(auth.dbUser.id, dto);
  }

  @Get()
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'List volunteers with search, filters and paging (staff only)' })
  listVolunteers(@Query() query: VolunteerListQueryDto) {
    return this.ops.listVolunteers(query);
  }

  // ----- Signed-in volunteer (declared before ":id" routes) -----

  @Get('me')
  @Roles(Role.VOLUNTEER)
  @ApiOperation({ summary: 'My volunteer record, deployment, attendance and incidents' })
  getMine(@CurrentUser() auth: AuthContext) {
    return this.volunteersService.getMine(auth.dbUser.id);
  }

  @Post('me/check-in')
  @Roles(Role.VOLUNTEER)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Check in to my shift' })
  checkIn(@CurrentUser() auth: AuthContext, @Body() geo: GeoDto) {
    return this.volunteersService.checkIn(auth.dbUser.id, geo);
  }

  @Post('me/check-out')
  @Roles(Role.VOLUNTEER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check out of my shift' })
  checkOut(@CurrentUser() auth: AuthContext) {
    return this.volunteersService.checkOut(auth.dbUser.id);
  }

  @Patch('me/status')
  @Roles(Role.VOLUNTEER)
  @ApiOperation({ summary: 'Set on duty / on break while checked in' })
  setStatus(@CurrentUser() auth: AuthContext, @Body() dto: DutyStatusDto) {
    return this.volunteersService.setDutyStatus(auth.dbUser.id, dto);
  }

  @Patch('me/checklist')
  @Roles(Role.VOLUNTEER)
  @ApiOperation({ summary: 'Tick or untick a station checklist item' })
  updateChecklist(@CurrentUser() auth: AuthContext, @Body() dto: ChecklistItemDto) {
    return this.volunteersService.updateChecklist(auth.dbUser.id, dto);
  }

  @Get('me/incidents')
  @Roles(Role.VOLUNTEER)
  @ApiOperation({ summary: 'Incidents I reported or that happened at my station' })
  myIncidents(@CurrentUser() auth: AuthContext) {
    return this.volunteersService.listMyIncidents(auth.dbUser.id);
  }

  @Post('me/incidents')
  @Roles(Role.VOLUNTEER)
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Report an incident or raise an SOS alert for race control' })
  createIncident(@CurrentUser() auth: AuthContext, @Body() dto: CreateIncidentDto) {
    return this.volunteersService.createIncident(auth.dbUser.id, dto);
  }

  @Patch('me')
  @Roles(Role.VOLUNTEER)
  @ApiOperation({ summary: 'Update my volunteer details (T-shirt, emergency contact, availability...)' })
  updateMine(@CurrentUser() auth: AuthContext, @Body() dto: UpdateMyVolunteerDto) {
    return this.volunteersService.updateMine(auth.dbUser.id, dto);
  }

  @Post('me/withdraw')
  @Roles(Role.VOLUNTEER)
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @ApiOperation({ summary: 'Withdraw from volunteering; upcoming shifts are released' })
  withdraw(@CurrentUser() auth: AuthContext, @Body() dto: WithdrawVolunteerDto) {
    return this.volunteersService.withdraw(auth.dbUser.id, dto.reason);
  }

  @Post('me/rejoin')
  @Roles(Role.VOLUNTEER)
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @ApiOperation({ summary: 'Ask to volunteer again after withdrawing' })
  rejoin(@CurrentUser() auth: AuthContext) {
    return this.volunteersService.rejoin(auth.dbUser.id);
  }

  @Post('me/shifts/:id/confirm')
  @Roles(Role.VOLUNTEER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm a shift the volunteer desk gave me' })
  confirmShift(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.ops.confirmShift(auth.dbUser.id, id);
  }

  @Post('me/shifts/:id/decline')
  @Roles(Role.VOLUNTEER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Decline a shift, with a reason (the volunteer desk is told)' })
  declineShift(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DeclineShiftDto) {
    return this.ops.declineShift(auth.dbUser.id, id, dto.reason);
  }

  @Get('me/messages')
  @Roles(Role.VOLUNTEER)
  @ApiOperation({ summary: 'My thread with the volunteer desk (opening it marks it read)' })
  myMessages(@CurrentUser() auth: AuthContext) {
    return this.ops.volunteerThread(auth.dbUser.id);
  }

  @Post('me/messages')
  @Roles(Role.VOLUNTEER)
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @ApiOperation({ summary: 'Message the volunteer desk' })
  postMessage(@CurrentUser() auth: AuthContext, @Body() dto: VolunteerMessageDto) {
    return this.ops.volunteerPostMessage(auth.dbUser.id, dto);
  }

  @Post('me/reappeal')
  @Roles(Role.VOLUNTEER)
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @ApiOperation({ summary: 'Re-appeal a rejected volunteer application, with a reason' })
  reappeal(@CurrentUser() auth: AuthContext, @Body() dto: ReappealVolunteerDto) {
    return this.volunteersService.reappeal(auth.dbUser.id, dto.reason);
  }

  // ----- Staff -----

  @Post(':id/approve')
  @Roles(Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a pending, rejected or withdrawn volunteer (staff only)' })
  approve(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VolunteerDecisionDto) {
    return this.volunteersService.approve(id, { actor: actorOf(auth), version: dto.version });
  }

  @Post(':id/reject')
  @Roles(Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject a pending application or remove an approved volunteer (staff only)' })
  reject(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VolunteerDecisionDto) {
    return this.volunteersService.reject(id, dto.note, { actor: actorOf(auth), version: dto.version });
  }
}

/**
 * Staff volunteer operations: stations, shifts per race category, attendance, the message thread, announcements
 * and the race-day roster. SUPER_ADMIN only, like the rest of the console.
 */
@ApiTags('Volunteers (staff)')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('admin/volunteers')
export class AdminVolunteersController {
  constructor(
    private readonly volunteers: VolunteersService,
    private readonly ops: VolunteerOpsService,
  ) {}

  // Static paths first, so they are never read as a volunteer id.

  @Get('roster')
  @ApiOperation({ summary: 'Race-day roster for one day (India time): arrived, on break, late, no-show' })
  @ApiQuery({ name: 'day', required: false, example: '2027-11-21' })
  @ApiQuery({ name: 'stationId', required: false })
  @ApiQuery({ name: 'raceCategoryId', required: false })
  roster(@Query('day') day?: string, @Query('stationId') stationId?: string, @Query('raceCategoryId') raceCategoryId?: string) {
    if (stationId) uuid.transform(stationId, { type: 'query' });
    if (raceCategoryId) uuid.transform(raceCategoryId, { type: 'query' });
    return this.ops.roster({ day, stationId, raceCategoryId });
  }

  @Get('stations')
  @ApiOperation({ summary: 'Stations with upcoming headcount per race' })
  stations() {
    return this.ops.listStations();
  }

  @Post('stations')
  @HttpCode(HttpStatus.CREATED)
  createStation(@CurrentUser() auth: AuthContext, @Body() dto: StationDto) {
    return this.ops.createStation(dto, actorOf(auth));
  }

  @Patch('stations/:stationId')
  updateStation(@CurrentUser() auth: AuthContext, @Param('stationId', ParseUUIDPipe) id: string, @Body() dto: UpdateStationDto) {
    return this.ops.updateStation(id, dto, actorOf(auth));
  }

  @Delete('stations/:stationId')
  deleteStation(@CurrentUser() auth: AuthContext, @Param('stationId', ParseUUIDPipe) id: string) {
    return this.ops.deleteStation(id, actorOf(auth));
  }

  @Post('announce')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ summary: 'Message a group of approved volunteers (all, or by station / race / role)' })
  announce(@CurrentUser() auth: AuthContext, @Body() dto: AnnounceDto) {
    return this.ops.announce(dto, actorOf(auth));
  }

  @Post('shifts/bulk')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Give the same shift to several volunteers; each is placed or refused on its own' })
  bulkShifts(@CurrentUser() auth: AuthContext, @Body() dto: BulkShiftDto) {
    return this.ops.bulkCreateShifts(dto, actorOf(auth));
  }

  @Patch('shifts/:shiftId')
  @ApiOperation({ summary: 'Change a shift; a new time, place or race needs the volunteer to confirm again' })
  updateShift(@CurrentUser() auth: AuthContext, @Param('shiftId', ParseUUIDPipe) id: string, @Body() dto: UpdateShiftDto) {
    return this.ops.updateShift(id, dto, actorOf(auth));
  }

  @Post('shifts/:shiftId/cancel')
  @HttpCode(HttpStatus.OK)
  cancelShift(@CurrentUser() auth: AuthContext, @Param('shiftId', ParseUUIDPipe) id: string, @Body() dto: CancelShiftDto) {
    return this.ops.cancelShift(id, dto, actorOf(auth));
  }

  @Post('shifts/:shiftId/no-show')
  @HttpCode(HttpStatus.OK)
  noShow(@CurrentUser() auth: AuthContext, @Param('shiftId', ParseUUIDPipe) id: string, @Body() dto: VolunteerDecisionDto) {
    return this.ops.markNoShow(id, dto.version, actorOf(auth));
  }

  @Post('attendance/:attendanceId/check-out')
  @HttpCode(HttpStatus.OK)
  checkOut(@CurrentUser() auth: AuthContext, @Param('attendanceId', ParseUUIDPipe) id: string) {
    return this.ops.staffCheckOut(id, actorOf(auth));
  }

  @Patch('attendance/:attendanceId')
  @ApiOperation({ summary: 'Correct check-in / check-out times (the volunteer is told)' })
  correctAttendance(@CurrentUser() auth: AuthContext, @Param('attendanceId', ParseUUIDPipe) id: string, @Body() dto: StaffAttendanceDto) {
    return this.ops.correctAttendance(id, dto, actorOf(auth));
  }

  @Get(':id')
  @ApiOperation({ summary: 'One volunteer: details, shifts, attendance, messages (with staff notes) and incidents' })
  volunteer(@Param('id', ParseUUIDPipe) id: string) {
    return this.ops.adminVolunteer(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: "Correct a volunteer's details" })
  update(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StaffUpdateVolunteerDto) {
    return this.volunteers.staffUpdate(id, dto, actorOf(auth));
  }

  @Post(':id/messages')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  message(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StaffVolunteerMessageDto) {
    return this.ops.staffPostMessage(id, dto, actorOf(auth));
  }

  @Post(':id/shifts')
  @HttpCode(HttpStatus.CREATED)
  createShift(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateShiftDto) {
    return this.ops.createShift(id, dto, actorOf(auth));
  }

  @Post(':id/check-in')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Check a volunteer in on their behalf (defaults to the shift happening now)' })
  checkIn(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StaffCheckInDto) {
    return this.ops.staffCheckIn(id, dto, actorOf(auth));
  }
}

/** Race-control incident feed (staff only). */
@ApiTags('Incidents')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('incidents')
export class IncidentsController {
  constructor(private readonly volunteersService: VolunteersService) {}

  @Get()
  @ApiOperation({ summary: 'All incidents and SOS alerts, unresolved SOS first' })
  @ApiQuery({ name: 'status', required: false, enum: ['OPEN', 'ACKNOWLEDGED', 'RESOLVED'] })
  list(@Query('status') status?: string) {
    return this.volunteersService.listIncidents(status);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Acknowledge or resolve an incident (refused if someone else updated it first)' })
  update(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateIncidentDto) {
    return this.volunteersService.updateIncident(id, dto, actorOf(auth));
  }
}
