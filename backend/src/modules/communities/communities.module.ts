import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { AdminCommunitiesController } from './admin-communities.controller';
import { CommunitiesController } from './communities.controller';
import { CommunitiesService } from './communities.service';

@Module({
  imports: [ChatModule],
  controllers: [CommunitiesController, AdminCommunitiesController],
  providers: [CommunitiesService],
  exports: [CommunitiesService],
})
export class CommunitiesModule {}
