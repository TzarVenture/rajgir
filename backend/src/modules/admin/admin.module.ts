import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { PublicEventsController } from './public-events.controller';

@Module({
  imports: [ChatModule],
  controllers: [AdminController, PublicEventsController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}

