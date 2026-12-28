import { Module } from '@nestjs/common';
import { AdminRaceDayController, RaceDayController } from './race-day.controller';
import { RaceDayService } from './race-day.service';

/** Runners' race-day arrival check-in against their race's location, and staff arrival tracking. */
@Module({
  controllers: [RaceDayController, AdminRaceDayController],
  providers: [RaceDayService],
  exports: [RaceDayService],
})
export class RaceDayModule {}
