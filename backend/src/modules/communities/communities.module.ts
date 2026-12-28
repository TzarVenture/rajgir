import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { AdminCommunitiesController } from './admin-communities.controller';
import { CommunitiesController } from './communities.controller';
import { CommunitiesService } from './communities.service';
import { TrainingController } from './training.controller';
import { TrainingService } from './training.service';

@Module({
  imports: [ChatModule],
  controllers: [CommunitiesController, AdminCommunitiesController, TrainingController],
  providers: [CommunitiesService, TrainingService],
  exports: [CommunitiesService],
})
export class CommunitiesModule {}
