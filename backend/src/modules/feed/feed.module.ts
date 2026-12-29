import { Module } from '@nestjs/common';
import { FeedMediaService } from './feed-media.service';
import { FeedReportsController } from './feed-reports.controller';
import { FeedReportsService } from './feed-reports.service';
import { FeedController } from './feed.controller';
import { FeedService } from './feed.service';

@Module({
  controllers: [FeedController, FeedReportsController],
  providers: [FeedService, FeedMediaService, FeedReportsService],
})
export class FeedModule {}
