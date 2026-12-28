import { Module } from '@nestjs/common';
import { AdminVolunteersController, IncidentsController, VolunteersController } from './volunteers.controller';
import { VolunteersService } from './volunteers.service';
import { VolunteerOpsService } from './volunteer-ops.service';
import { VolunteerRemindersService } from './volunteer-reminders.service';
import { VolunteerAttendanceService } from './volunteer-attendance.service';
import { AdminVolunteerAttendanceController, MyVolunteerAttendanceController } from './volunteer-attendance.controller';

@Module({
  // The attendance controllers come first so /volunteers/me/attendance is not taken by a broader route.
  controllers: [MyVolunteerAttendanceController, AdminVolunteerAttendanceController, VolunteersController, AdminVolunteersController, IncidentsController],
  providers: [VolunteersService, VolunteerOpsService, VolunteerAttendanceService, VolunteerRemindersService],
  exports: [VolunteersService, VolunteerOpsService, VolunteerAttendanceService],
})
export class VolunteersModule {}
