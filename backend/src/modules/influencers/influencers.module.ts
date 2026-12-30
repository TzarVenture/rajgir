import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { InfluencersAdminController } from './influencers-admin.controller';
import { InfluencersAdminService } from './influencers-admin.service';
import { InfluencersController, ReferralClicksController } from './influencers.controller';
import { InfluencersService } from './influencers.service';
import { ReferralsService } from './referrals.service';
import { YouTubeFetcher } from './youtube.fetcher';
import { YouTubeRefreshService } from './youtube-refresh.service';

/** Influencers: application, profile, social accounts, staff management and referral links. */
@Module({
  imports: [AdminModule],
  controllers: [InfluencersController, ReferralClicksController, InfluencersAdminController],
  providers: [InfluencersService, InfluencersAdminService, ReferralsService, YouTubeFetcher, YouTubeRefreshService],
})
export class InfluencersModule {}
