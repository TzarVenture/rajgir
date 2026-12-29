import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { VolunteersModule } from '../volunteers/volunteers.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { AdminVendorsController } from './admin-vendors.controller';
import { AdminVendorsService } from './admin-vendors.service';
import { PublicEventsController } from './public-events.controller';
import { AdminRaceRoutesController } from './admin-race-routes.controller';
import { RaceRoutesService } from './race-routes.service';
import { VendorOpsService } from '../registrations/vendor-ops.service';

@Module({
  imports: [ChatModule, VolunteersModule],
  controllers: [AdminController, AdminVendorsController, AdminRaceRoutesController, PublicEventsController],
  providers: [AdminService, AdminVendorsService, VendorOpsService, RaceRoutesService],
  exports: [AdminService],
})
export class AdminModule {}

