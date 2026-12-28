import { Body, Controller, DefaultValuePipe, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { CancelSessionDto, CheckInDto, ExtraSessionDto, MarkAttendanceDto, TrainingScheduleDto } from './dto/training.dto';
import { TrainingService } from './training.service';

/** Training attendance. Members check in; the community's owner and admins manage and read it. */
@ApiTags('Training attendance')
@ApiBearerAuth()
@Controller('communities/:id/training')
export class TrainingController {
  constructor(private readonly training: TrainingService) {}

  @Get()
  @ApiOperation({ summary: 'Member: the open session, the next one, and my own attendance' })
  mine(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.training.mine(auth.dbUser.id, id);
  }

  @Post('check-in')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Member: mark my attendance from where I am (the position is not stored)' })
  checkIn(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CheckInDto) {
    return this.training.checkIn(auth.dbUser.id, id, dto);
  }

  @Get('report')
  @ApiOperation({ summary: 'Owner or admin: sessions and every member’s attendance over the last N days' })
  report(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Query('days', new DefaultValuePipe(30), ParseIntPipe) days: number) {
    return this.training.report(auth.dbUser.id, id, Math.min(Math.max(days, 1), 400));
  }

  @Put('schedule')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner or admin: set the weekly training days and times' })
  schedule(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TrainingScheduleDto) {
    return this.training.setSchedule(auth.dbUser.id, id, dto.slots);
  }

  @Post('sessions')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner or admin: add a one-off session' })
  add(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ExtraSessionDto) {
    return this.training.addSession(auth.dbUser.id, id, dto);
  }

  @Patch('sessions/:sessionId')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner or admin: cancel or restore a session' })
  cancel(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: CancelSessionDto,
  ) {
    return this.training.cancelSession(auth.dbUser.id, id, sessionId, dto.cancelled);
  }

  @Put('sessions/:sessionId')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner or admin: move a one-off session that has no attendance' })
  update(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: ExtraSessionDto,
  ) {
    return this.training.updateSession(auth.dbUser.id, id, sessionId, dto);
  }

  @Delete('sessions/:sessionId')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner or admin: delete a session and its attendance' })
  remove(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('sessionId', ParseUUIDPipe) sessionId: string) {
    return this.training.deleteSession(auth.dbUser.id, id, sessionId);
  }

  @Put('sessions/:sessionId/members/:userId')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({ summary: 'Owner or admin: mark a member present or remove their attendance, with a reason' })
  mark(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: MarkAttendanceDto,
  ) {
    return this.training.mark(auth.dbUser.id, id, sessionId, userId, dto);
  }
}
