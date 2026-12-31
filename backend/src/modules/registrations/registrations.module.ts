import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { DraftRemindersService } from './draft-reminders.service';
import { GroupOpsController } from './group-ops.controller';
import { GroupOpsService } from './group-ops.service';
import { RegistrationsController } from './registrations.controller';
import { RegistrationsService } from './registrations.service';
import { VendorPortalController } from './vendor-portal.controller';
import { VendorPortalService } from './vendor-portal.service';
import { VendorOpsService } from './vendor-ops.service';

@Module({
  imports: [ChatModule],
  controllers: [RegistrationsController, GroupOpsController, VendorPortalController],
  providers: [RegistrationsService, GroupOpsService, VendorPortalService, VendorOpsService, DraftRemindersService],
  exports: [RegistrationsService, GroupOpsService, VendorPortalService, VendorOpsService],
})
export class RegistrationsModule {}

