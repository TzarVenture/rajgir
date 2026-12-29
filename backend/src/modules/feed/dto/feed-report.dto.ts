import { FeedReportStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, Min } from 'class-validator';

export class ListFeedReportsQueryDto {
  @IsOptional()
  @IsEnum(FeedReportStatus)
  status?: FeedReportStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

export class ResolveFeedReportDto {
  @IsIn(['REMOVE', 'DISMISS'], { message: 'Choose Remove or Keep.' })
  action: 'REMOVE' | 'DISMISS';
}
