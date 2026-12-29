import { FeedReportStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { MAX_REPORT_DETAILS, REPORT_REASONS, type ReportReason } from '../../feed/feed.rules';
import { MAX_STATUS_LENGTH, STATUS_BACKGROUNDS, type StatusBackground } from '../statuses.rules';

/** Browsers submit line breaks as CRLF; count them once, the way they are stored. */
const unixLines = () => Transform(({ value }) => (typeof value === 'string' ? value.replace(/\r\n?/g, '\n') : value));

/** The fields sent next to the (optional) file. */
export class CreateStatusDto {
  @IsOptional()
  @unixLines()
  @IsString()
  @MaxLength(MAX_STATUS_LENGTH)
  body?: string;

  @IsOptional()
  @IsIn([...STATUS_BACKGROUNDS], { message: 'Choose one of the colours.' })
  background?: StatusBackground;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20000)
  width?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20000)
  height?: number;
}

export class UpdateStatusDto {
  @unixLines()
  @IsString()
  @MaxLength(MAX_STATUS_LENGTH)
  body: string;

  @IsOptional()
  @IsIn([...STATUS_BACKGROUNDS], { message: 'Choose one of the colours.' })
  background?: StatusBackground;
}

export class ReportStatusDto {
  @IsIn([...REPORT_REASONS], { message: 'Choose a reason.' })
  reason: ReportReason;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_REPORT_DETAILS)
  details?: string;
}

export class ListStatusReportsQueryDto {
  @IsOptional()
  @IsEnum(FeedReportStatus)
  status?: FeedReportStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

export class ResolveStatusReportDto {
  @IsIn(['REMOVE', 'DISMISS'], { message: 'Choose Remove or Keep.' })
  action: 'REMOVE' | 'DISMISS';
}
