import { ChatReportAction, ChatReportStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class ListChatReportsQueryDto {
  @IsOptional()
  @IsEnum(ChatReportStatus)
  status?: ChatReportStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export const RESOLVE_STATUSES = [ChatReportStatus.RESOLVED, ChatReportStatus.UNDER_REVIEW, ChatReportStatus.DISMISSED] as const;

export class ResolveChatReportDto {
  @IsIn([...RESOLVE_STATUSES], { message: 'Choose a valid status.' })
  status: (typeof RESOLVE_STATUSES)[number];

  @IsOptional()
  @IsEnum(ChatReportAction)
  actionTaken?: ChatReportAction;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  adminNotes?: string;
}
