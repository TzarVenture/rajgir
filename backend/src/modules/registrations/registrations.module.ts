import { Module } from '@nestjs/common';
import { GroupOpsController } from './group-ops.controller';
import { GroupOpsService } from './group-ops.service';
import { RegistrationsController } from './registrations.controller';
import { RegistrationsService } from './registrations.service';
import { VendorPortalController } from './vendor-portal.controller';
import { VendorPortalService } from './vendor-portal.service';

@Module({
  controllers: [RegistrationsController, GroupOpsController, VendorPortalController],
  providers: [RegistrationsService, GroupOpsService, VendorPortalService],
  exports: [RegistrationsService, GroupOpsService, VendorPortalService],
})
export class RegistrationsModule {}

