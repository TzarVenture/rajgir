import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { REPORT_REASONS } from '../chat.rules';

export class MessagesQueryDto {
  @IsOptional()
  @IsUUID()
  before?: string;
}

export class OpenDirectDto {
  @IsUUID()
  userId: string;
}

export class ChannelRefDto {
  @IsUUID()
  channelId: string;
}

export class BlockDto {
  @IsUUID()
  userId: string;
}

export class PeopleQueryDto {
  @IsString()
  @MaxLength(60)
  q: string;
}

export class ReportChatDto {
  @IsIn([...REPORT_REASONS], { message: 'Pick a reason for the report.' })
  reason: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  /** Community chats only: who is being reported (a direct chat always reports the other person). */
  @IsOptional()
  @IsUUID('all', { message: 'Choose the person you are reporting.' })
  reportedUserId?: string;
}
