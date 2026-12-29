import { Module } from '@nestjs/common';
import { StatusCleanupService } from './status-cleanup.service';
import { StatusReportsController } from './status-reports.controller';
import { StatusReportsService } from './status-reports.service';
import { StatusesController } from './statuses.controller';
import { StatusesService } from './statuses.service';

@Module({
  controllers: [StatusesController, StatusReportsController],
  providers: [StatusesService, StatusReportsService, StatusCleanupService],
})
export class StatusesModule {}
