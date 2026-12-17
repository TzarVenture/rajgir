import { Module } from '@nestjs/common';
import { AdminTourismController } from './admin-tourism.controller';
import { TourismController } from './tourism.controller';
import { TourismService } from './tourism.service';

/** Tourism marketplace: partner packages, guest bookings, staff review. Payments live in PaymentsModule. */
@Module({
  controllers: [TourismController, AdminTourismController],
  providers: [TourismService],
  exports: [TourismService],
})
export class TourismModule {}
