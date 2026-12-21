import { Module } from '@nestjs/common';
import { AdminTourismController } from './admin-tourism.controller';
import { TourismDeadlinesService } from './tourism-deadlines.service';
import { TourismPartnerService } from './tourism-partner.service';
import { TourismController } from './tourism.controller';
import { TourismService } from './tourism.service';

/** Tourism marketplace: partner packages, guest bookings, staff review. Payments live in PaymentsModule. */
@Module({
  controllers: [TourismController, AdminTourismController],
  providers: [TourismService, TourismPartnerService, TourismDeadlinesService],
  exports: [TourismService],
})
export class TourismModule {}
