import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { PublicEventsController } from './public-events.controller';

@Module({
  controllers: [AdminController, PublicEventsController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}

