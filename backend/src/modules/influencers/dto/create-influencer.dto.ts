import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional, PartialType, PickType } from '@nestjs/swagger';
import { SignupAccountDto } from '../../runners/dto/create-runner.dto';
import { MAX_COUNT, MAX_SOCIAL_ACCOUNTS, PLATFORMS, REFERRAL_DESTINATIONS, REVIEW_DECISIONS, type Platform, type ReviewDecision } from '../influencers.rules';

export class SocialAccountDto {
  @ApiProperty({ enum: PLATFORMS })
  @IsIn(PLATFORMS)
  platform: Platform;

  @ApiProperty({ example: 'https://instagram.com/thepatnarunner', description: 'Link or username' })
  @IsString()
  @IsNotEmpty({ message: 'Enter the link or username of each social account.' })
  @MaxLength(500)
  profile: string;

  @ApiPropertyOptional({ example: 45000, description: 'Not needed when YouTube numbers are fetched automatically' })
  @IsOptional()
  @IsInt({ message: 'Enter followers as a whole number, for example 45000.' })
  @Min(0)
  @Max(MAX_COUNT)
  followers?: number | null;

  @ApiPropertyOptional({ example: 12000, description: 'People reached by a typical post' })
  @IsOptional()
  @IsInt({ message: 'Enter reach as a whole number, for example 12000.' })
  @Min(0)
  @Max(MAX_COUNT)
  avgReach?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class UpdateSocialAccountDto extends PartialType(SocialAccountDto) {}

export class CreateInfluencerDto {
  // Name, email and mobile are not accepted here: they come from the signed-in account (users table).

  @ApiPropertyOptional({ example: 'The Patna Runner' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  stageName?: string;

  @ApiPropertyOptional({ example: 'Patna' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  city?: string;

  @ApiPropertyOptional({ example: 'India', default: 'India' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  country?: string;

  @ApiPropertyOptional({ example: 'I film long runs across Bihar.' })
  @IsOptional()
  @IsString()
  @MaxLength(600)
  bio?: string;

  @ApiPropertyOptional({ example: 'Hindi, English' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  languages?: string;

  @ApiProperty({ example: 'Fitness & Running' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  targetNiche: string;

  @ApiProperty({ example: '3 Reels, 5 Stories, Race Day Vlog' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  collaborationDeliverables: string;

  @ApiProperty({ type: () => [SocialAccountDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Add at least one social account.' })
  @ArrayMaxSize(MAX_SOCIAL_ACCOUNTS)
  @ValidateNested({ each: true })
  @Type(() => SocialAccountDto)
  socialAccounts: SocialAccountDto[];
}

/** Social accounts are edited one at a time through their own routes. */
export class UpdateInfluencerDto extends PartialType(
  PickType(CreateInfluencerDto, ['stageName', 'city', 'country', 'bio', 'languages', 'targetNiche', 'collaborationDeliverables'] as const),
) {}

export class RegisterInfluencerWithAccountDto {
  @ApiProperty({ type: () => SignupAccountDto })
  @ValidateNested()
  @Type(() => SignupAccountDto)
  account: SignupAccountDto;

  @ApiProperty({ type: () => CreateInfluencerDto })
  @ValidateNested()
  @Type(() => CreateInfluencerDto)
  registration: CreateInfluencerDto;
}

// ---------- Referral links ----------

export class ReferralRequestDto {
  @ApiPropertyOptional({ example: 'I want to share links on Instagram and YouTube.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CreateReferralLinkDto {
  @ApiProperty({ example: 'Instagram bio' })
  @IsString()
  @IsNotEmpty({ message: 'Give the link a name, for example Instagram bio.' })
  @MaxLength(60)
  label: string;

  @ApiPropertyOptional({ example: 'RAVI10', description: 'Left out: one is made for you' })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  code?: string;

  @ApiPropertyOptional({ enum: REFERRAL_DESTINATIONS })
  @IsOptional()
  @IsIn(REFERRAL_DESTINATIONS)
  destination?: string;
}

export class UpdateReferralLinkDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  label?: string;

  @ApiPropertyOptional({ enum: REFERRAL_DESTINATIONS })
  @IsOptional()
  @IsIn(REFERRAL_DESTINATIONS)
  destination?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ReferralClickDto {
  @ApiProperty({ example: 'RAVI10' })
  @IsString()
  @MaxLength(24)
  code: string;

  @ApiProperty({ description: "Random id from the visitor's cookie" })
  @IsString()
  @MaxLength(36)
  visitorId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  userAgent?: string;
}

// ---------- Staff ----------

export class ReviewInfluencerDto {
  @ApiProperty({ enum: REVIEW_DECISIONS })
  @IsIn(REVIEW_DECISIONS)
  decision: ReviewDecision;

  @ApiPropertyOptional({ description: 'Shown to the influencer. Required to reject or suspend.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class AdminCreateInfluencerDto extends RegisterInfluencerWithAccountDto {}

export class AdminUpdateInfluencerDto extends UpdateInfluencerDto {
  @ApiPropertyOptional({ description: 'Staff only' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  adminNotes?: string;
}

export class AdminUpdateSocialAccountDto extends UpdateSocialAccountDto {
  @ApiPropertyOptional({ description: 'Staff opened the profile and confirmed it' })
  @IsOptional()
  @IsBoolean()
  checked?: boolean;
}

export class AdminReferralAccessDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 100 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  maxLinks?: number;
}
