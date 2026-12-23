import { Module } from '@nestjs/common';
import { AdminVolunteersController, IncidentsController, VolunteersController } from './volunteers.controller';
import { VolunteersService } from './volunteers.service';
import { VolunteerOpsService } from './volunteer-ops.service';
import { VolunteerRemindersService } from './volunteer-reminders.service';

@Module({
  controllers: [VolunteersController, AdminVolunteersController, IncidentsController],
  providers: [VolunteersService, VolunteerOpsService, VolunteerRemindersService],
  exports: [VolunteersService, VolunteerOpsService],
})
export class VolunteersModule {}
