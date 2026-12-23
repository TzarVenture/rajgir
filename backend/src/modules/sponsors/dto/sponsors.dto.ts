import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { DELIVERABLE_OWNERS, DELIVERABLE_STATUSES, MAX_SPONSOR_PAYMENT_INR, MESSAGE_TOPICS } from '../sponsors.rules';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The record's updatedAt as the client last saw it; a newer one means someone else changed it (409). */
class Versioned {
  @ApiPropertyOptional({ description: 'updatedAt the client last saw' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  version?: string;
}

export class SponsorMessageDto {
  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  body: string;

  @ApiPropertyOptional({ enum: MESSAGE_TOPICS })
  @IsOptional()
  @IsIn(MESSAGE_TOPICS)
  topic?: (typeof MESSAGE_TOPICS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  refId?: string;
}

export class StaffSponsorMessageDto extends SponsorMessageDto {
  @ApiPropertyOptional({ description: 'Staff-only note, never shown to the sponsor' })
  @IsOptional()
  @IsBoolean()
  internal?: boolean;
}

export class SendSponsorTermsDto {
  @ApiProperty({ example: 'Gold Partner' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  tier: string;

  @ApiProperty({ example: 500000 })
  @IsInt()
  @Min(1)
  @Max(MAX_SPONSOR_PAYMENT_INR * 10)
  amountInr: number;

  @ApiProperty({ description: 'What the sponsor gets, one item per line' })
  @IsString()
  @MinLength(3)
  @MaxLength(5000)
  inclusions: string;

  @ApiPropertyOptional({ example: '50% on signing, 50% by 31 Jan 2027' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  paymentTerms?: string;
}

export class RespondSponsorTermsDto {
  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class RequestTermsChangesDto {
  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  note: string;
}

export class ReleaseSponsorPaymentDto {
  @ApiProperty({ example: 'Gold tier — first instalment' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title: string;

  @ApiProperty({ example: 250000 })
  @IsInt()
  @Min(1)
  @Max(MAX_SPONSOR_PAYMENT_INR)
  amountInr: number;

  @ApiPropertyOptional({ example: '2027-01-31' })
  @IsOptional()
  @Matches(DATE, { message: 'dueDate must be YYYY-MM-DD' })
  dueDate?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class UpdateSponsorPaymentDto extends Versioned {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_SPONSOR_PAYMENT_INR)
  amountInr?: number;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD, or empty to clear' })
  @IsOptional()
  @Matches(/^(\d{4}-\d{2}-\d{2})?$/, { message: 'dueDate must be YYYY-MM-DD' })
  dueDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CancelSponsorPaymentDto extends Versioned {
  @ApiProperty({ maxLength: 300 })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;
}

export class SponsorPaymentOrderDto {
  @ApiProperty()
  @IsUUID()
  paymentId: string;
}

export class CreateSponsorDeliverableDto {
  @ApiProperty({ example: 'Logo on the race t-shirt (back)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  details?: string;

  @ApiPropertyOptional({ enum: DELIVERABLE_OWNERS })
  @IsOptional()
  @IsIn(DELIVERABLE_OWNERS)
  owner?: (typeof DELIVERABLE_OWNERS)[number];

  @ApiPropertyOptional({ example: '2027-01-15' })
  @IsOptional()
  @Matches(/^(\d{4}-\d{2}-\d{2})?$/, { message: 'dueDate must be YYYY-MM-DD' })
  dueDate?: string;

  @ApiPropertyOptional({ enum: DELIVERABLE_STATUSES })
  @IsOptional()
  @IsIn(DELIVERABLE_STATUSES)
  status?: (typeof DELIVERABLE_STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^(https?:\/\/\S+)?$/i, { message: 'proofUrl must be an http(s) link' })
  @MaxLength(500)
  proofUrl?: string;
}

export class UpdateSponsorDeliverableDto extends Versioned {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  details?: string;

  @ApiPropertyOptional({ enum: DELIVERABLE_OWNERS })
  @IsOptional()
  @IsIn(DELIVERABLE_OWNERS)
  owner?: (typeof DELIVERABLE_OWNERS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^(\d{4}-\d{2}-\d{2})?$/, { message: 'dueDate must be YYYY-MM-DD' })
  dueDate?: string;

  @ApiPropertyOptional({ enum: DELIVERABLE_STATUSES })
  @IsOptional()
  @IsIn(DELIVERABLE_STATUSES)
  status?: (typeof DELIVERABLE_STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^(https?:\/\/\S+)?$/i, { message: 'proofUrl must be an http(s) link' })
  @MaxLength(500)
  proofUrl?: string;
}

/** What a sponsor may change on a checklist item they own. */
export class SponsorUpdateDeliverableDto extends Versioned {
  @ApiPropertyOptional({ enum: DELIVERABLE_STATUSES })
  @IsOptional()
  @IsIn(DELIVERABLE_STATUSES)
  status?: (typeof DELIVERABLE_STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^(https?:\/\/\S+)?$/i, { message: 'proofUrl must be an http(s) link' })
  @MaxLength(500)
  proofUrl?: string;
}

export const SPONSOR_ITEM_KINDS = ['offer', 'giveaway'] as const;
export type SponsorItemKind = (typeof SPONSOR_ITEM_KINDS)[number];

export class SponsorItemAppealDto {
  @ApiProperty({ description: 'Why the organisers should reconsider, or what should change', maxLength: 1000 })
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  reason: string;
}

