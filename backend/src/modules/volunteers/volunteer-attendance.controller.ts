import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import {
  AttendanceMonthQueryDto,
  AttendanceRegisterQueryDto,
  AttendanceRequestDto,
  DecideAttendanceRequestDto,
  RecordAttendanceDto,
  VerifyBadgeDto,
} from './dto/volunteer-attendance.dto';
import { VolunteerAttendanceService } from './volunteer-attendance.service';
import { VolunteerStaffActor } from './volunteer-ops.service';

const actorOf = (auth: AuthContext): VolunteerStaffActor => ({ id: auth.dbUser.id, email: auth.dbUser.email, role: auth.dbUser.role ?? Role.SUPER_ADMIN });

/** The volunteer's own attendance: month calendar and correction requests. */
@ApiTags('Volunteer attendance')
@ApiBearerAuth()
@Roles(Role.VOLUNTEER)
@Controller('volunteers/me/attendance')
export class MyVolunteerAttendanceController {
  constructor(private readonly attendance: VolunteerAttendanceService) {}

  @Get()
  @ApiOperation({ summary: 'My shifts and check-ins for a month, with my correction requests' })
  calendar(@CurrentUser() auth: AuthContext, @Query() q: AttendanceMonthQueryDto) {
    return this.attendance.myCalendar(auth.dbUser.id, q.month);
  }

  @Post('requests')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ summary: 'Ask the volunteer desk to fix a missed check-in, a forgotten check-out or a wrong time' })
  request(@CurrentUser() auth: AuthContext, @Body() dto: AttendanceRequestDto) {
    return this.attendance.createRequest(auth.dbUser.id, dto);
  }
}

/** The staff attendance register, exports, correction requests and badge check. */
@ApiTags('Volunteer attendance (admin)')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('admin/volunteer-attendance')
export class AdminVolunteerAttendanceController {
  constructor(private readonly attendance: VolunteerAttendanceService) {}

  @Get()
  @ApiOperation({ summary: 'Attendance register for a day or range: summary, then a page of records or volunteers' })
  register(@Query() q: AttendanceRegisterQueryDto) {
    return this.attendance.register(q);
  }

  @Get('export')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @ApiOperation({ summary: 'Everything matching the filters, for a CSV download' })
  export(@Query() q: AttendanceRegisterQueryDto) {
    return this.attendance.exportRows(q);
  }

  @Get('volunteers/:volunteerId')
  @ApiOperation({ summary: "One volunteer's month calendar" })
  calendar(@Param('volunteerId', ParseUUIDPipe) id: string, @Query() q: AttendanceMonthQueryDto) {
    return this.attendance.calendar(id, q.month);
  }

  @Get('requests')
  @ApiOperation({ summary: 'Correction requests (waiting first)' })
  requests(@Query('status') status?: string) {
    return this.attendance.listRequests(status);
  }

  @Post('requests/:requestId/approve')
  @HttpCode(HttpStatus.OK)
  approve(@CurrentUser() auth: AuthContext, @Param('requestId', ParseUUIDPipe) id: string, @Body() dto: DecideAttendanceRequestDto) {
    return this.attendance.approveRequest(id, dto, actorOf(auth));
  }

  @Post('requests/:requestId/reject')
  @HttpCode(HttpStatus.OK)
  reject(@CurrentUser() auth: AuthContext, @Param('requestId', ParseUUIDPipe) id: string, @Body() dto: DecideAttendanceRequestDto) {
    return this.attendance.rejectRequest(id, dto, actorOf(auth));
  }

  @Post('record')
  @ApiOperation({ summary: 'Record attendance with times (for example a volunteer who was there but never checked in)' })
  record(@CurrentUser() auth: AuthContext, @Body() dto: RecordAttendanceDto) {
    return this.attendance.recordAttendance(dto, actorOf(auth));
  }

  @Post('badge/verify')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 120 } })
  @ApiOperation({ summary: 'Check a scanned volunteer badge QR' })
  verifyBadge(@Body() dto: VerifyBadgeDto) {
    return this.attendance.verifyBadge(dto.code);
  }
}
