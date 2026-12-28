import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { AdminSponsorsController } from './admin-sponsors.controller';
import { SponsorDealsController } from './sponsor-deals.controller';
import { SponsorDealsService } from './sponsor-deals.service';
import { SponsorRemindersService } from './sponsor-reminders.service';

/** Sponsor deals: messages, versioned terms, payment requests and the deliverables checklist. Paying lives in PaymentsModule. */
@Module({
  imports: [ChatModule],
  controllers: [SponsorDealsController, AdminSponsorsController],
  providers: [SponsorDealsService, SponsorRemindersService],
  exports: [SponsorDealsService],
})
export class SponsorsModule {}
