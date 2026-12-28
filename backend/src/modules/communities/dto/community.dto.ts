import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDefined, IsIn, IsInt, IsLatitude, IsLongitude, IsObject, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { MAX_RADIUS_M, MIN_RADIUS_M } from '../training.rules';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const COMMUNITY_VISIBILITIES = ['PUBLIC', 'PRIVATE'] as const;
export type CommunityVisibilityValue = (typeof COMMUNITY_VISIBILITIES)[number];
/** Seats in a new community (the owner included), and the most an admin can approve. */
export const DEFAULT_COMMUNITY_LIMIT = 100;
export const MAX_COMMUNITY_LIMIT = 1000;
/** Live communities one organiser may own without an appeal, and the most an admin can approve. */
export const DEFAULT_COMMUNITIES_PER_OWNER = 5;
export const MAX_COMMUNITIES_PER_OWNER = 50;
const VISIBILITY_MESSAGE = 'Choose Public or Private.';
/**
 * A Google Maps link: google.<tld>/maps..., maps.google.<tld>/..., maps.app.goo.gl/... or goo.gl/maps/...
 * https only and no spaces, so it can be shown as a plain directions link.
 */
export const GOOGLE_MAPS_URL = /^https:\/\/(?:(?:www\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?\/maps|maps\.google\.[a-z]{2,3}(?:\.[a-z]{2})?\/|maps\.app\.goo\.gl\/|goo\.gl\/maps\/)[^\s]*$/i;
const GROUND_MESSAGE = 'Add the ground where your group runs.';
/** Empty strings from the form mean "not given". */
const trimOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);

/** The place where the community runs (one per community). Only the name is required. */
export class CommunityGroundDto {
  @ApiProperty({ example: 'Rajgir Sports Complex', maxLength: 80 })
  @Transform(trim)
  @IsString()
  @Length(2, 80, { message: 'Ground name must be 2 to 80 characters.' })
  name: string;

  @ApiPropertyOptional({ example: 'Near Venu Van gate', maxLength: 120 })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(120, { message: 'Area or landmark can be at most 120 characters.' })
  area?: string | null;

  @ApiPropertyOptional({ example: 'https://maps.app.goo.gl/abc123', maxLength: 500 })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500, { message: 'The map link can be at most 500 characters.' })
  @Matches(GOOGLE_MAPS_URL, { message: 'Paste a Google Maps link (starts with https://maps.app.goo.gl/ or https://www.google.com/maps).' })
  mapUrl?: string | null;

  @ApiPropertyOptional({ example: 'Sun 6:00 AM, Wed 6:30 AM', maxLength: 80 })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(80, { message: 'Run days and time can be at most 80 characters.' })
  schedule?: string | null;

  @ApiPropertyOptional({ example: 'Meet at the main gate, near the parking.', maxLength: 200 })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(200, { message: 'The meeting point note can be at most 200 characters.' })
  meetingNote?: string | null;

  @ApiPropertyOptional({ example: 25.0283, description: 'With longitude: where members must be to mark attendance.' })
  @IsOptional()
  @IsLatitude({ message: 'Latitude must be between -90 and 90.' })
  latitude?: number | null;

  @ApiPropertyOptional({ example: 85.4214 })
  @IsOptional()
  @IsLongitude({ message: 'Longitude must be between -180 and 180.' })
  longitude?: number | null;

  @ApiPropertyOptional({ example: 150, minimum: MIN_RADIUS_M, maximum: MAX_RADIUS_M })
  @IsOptional()
  @IsInt()
  @Min(MIN_RADIUS_M, { message: `The check-in radius must be ${MIN_RADIUS_M} to ${MAX_RADIUS_M} m.` })
  @Max(MAX_RADIUS_M, { message: `The check-in radius must be ${MIN_RADIUS_M} to ${MAX_RADIUS_M} m.` })
  radiusM?: number | null;
}

export class CreateCommunityDto {
  @ApiProperty({ example: 'Rajgir Road Runners', maxLength: 80 })
  @Transform(trim)
  @IsString()
  @Length(3, 80, { message: 'Community name must be 3 to 80 characters.' })
  name: string;

  @ApiProperty({ example: 'Weekend long runs and race-day support for our club.', maxLength: 500 })
  @Transform(trim)
  @IsString()
  @Length(10, 500, { message: 'Describe the community in 10 to 500 characters.' })
  description: string;

  @ApiProperty({ example: 'Patna', maxLength: 64 })
  @Transform(trim)
  @IsString()
  @Length(2, 64, { message: 'Enter the city (2 to 64 characters).' })
  city: string;

  @ApiPropertyOptional({ example: 'Marathon training', maxLength: 64 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(64, { message: 'Focus can be at most 64 characters.' })
  focus?: string;

  @ApiPropertyOptional({ enum: COMMUNITY_VISIBILITIES, default: 'PUBLIC', description: 'PUBLIC: listed in Discover, anyone may ask to join. PRIVATE: hidden; only the owner adds their own runners.' })
  @IsOptional()
  @IsIn([...COMMUNITY_VISIBILITIES], { message: VISIBILITY_MESSAGE })
  visibility?: CommunityVisibilityValue;

  @ApiPropertyOptional({ default: false, description: 'Send messages: true = only the owner and admins can post in the group chat.' })
  @IsOptional()
  @IsBoolean({ message: 'Choose who can send messages.' })
  adminsOnlyPost?: boolean;

  @ApiPropertyOptional({
    type: [String],
    description: 'Runners from my own roster to add at creation. Required (at least one) for a PRIVATE community.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(DEFAULT_COMMUNITY_LIMIT - 1, { message: `A new community holds ${DEFAULT_COMMUNITY_LIMIT} members, you included: select at most ${DEFAULT_COMMUNITY_LIMIT - 1} runners.` })
  @IsUUID('4', { each: true, message: 'Select runners from your roster.' })
  memberIds?: string[];

  @ApiProperty({ type: CommunityGroundDto, description: 'Where the group runs. Every new community has one ground.' })
  @IsDefined({ message: GROUND_MESSAGE })
  @IsObject({ message: GROUND_MESSAGE })
  @ValidateNested()
  @Type(() => CommunityGroundDto)
  ground: CommunityGroundDto;
}

/** Owner edit: every field optional, same limits as create. An empty focus clears it. */
export class UpdateCommunityDto {
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(3, 80, { message: 'Community name must be 3 to 80 characters.' })
  name?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(10, 500, { message: 'Describe the community in 10 to 500 characters.' })
  description?: string;

  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 64, { message: 'Enter the city (2 to 64 characters).' })
  city?: string;

  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(64, { message: 'Focus can be at most 64 characters.' })
  focus?: string;

  @ApiPropertyOptional({ enum: COMMUNITY_VISIBILITIES })
  @IsOptional()
  @IsIn([...COMMUNITY_VISIBILITIES], { message: VISIBILITY_MESSAGE })
  visibility?: CommunityVisibilityValue;

  @ApiPropertyOptional({ default: false, description: 'Send messages: true = only the owner and admins can post in the group chat.' })
  @IsOptional()
  @IsBoolean({ message: 'Choose who can send messages.' })
  adminsOnlyPost?: boolean;

  @ApiPropertyOptional({ type: CommunityGroundDto, description: 'Replaces the ground where the group runs.' })
  @IsOptional()
  @IsObject({ message: GROUND_MESSAGE })
  @ValidateNested()
  @Type(() => CommunityGroundDto)
  ground?: CommunityGroundDto;
}

export class JoinRequestDto {
  @ApiPropertyOptional({ example: 'I run 10K every weekend in Patna.', maxLength: 200 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200, { message: 'The note can be at most 200 characters.' })
  note?: string;
}

export class CommunityQueryDto {
  @ApiPropertyOptional({ description: 'Search by community, club or city', maxLength: 60 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  q?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  page?: number;
}

export class AddCommunityMembersDto {
  @ApiProperty({ type: [String], description: 'User IDs of registered runners owned by this organizer' })
  @IsArray()
  @ArrayMinSize(1, { message: 'Select at least one runner to add.' })
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  userIds: string[];
}

/** Owner asks the organisers for more seats than the current limit. */
export class LimitAppealDto {
  @ApiProperty({ example: 150, minimum: 2, maximum: MAX_COMMUNITY_LIMIT })
  @Type(() => Number)
  @IsInt({ message: 'Enter a whole number of members.' })
  @Min(2)
  @Max(MAX_COMMUNITY_LIMIT, { message: `A community can have at most ${MAX_COMMUNITY_LIMIT} members.` })
  requestedLimit: number;

  @ApiProperty({ example: 'All 140 of our registered runners train together on weekends.', maxLength: 500 })
  @Transform(trim)
  @IsString()
  @Length(10, 500, { message: 'Explain why you need more members in 10 to 500 characters.' })
  reason: string;
}

/** Organiser asks to own more communities than their current limit (submit or edit an open request). */
export class CommunityQuotaAppealDto {
  @ApiProperty({ example: 8, minimum: 2, maximum: MAX_COMMUNITIES_PER_OWNER })
  @Type(() => Number)
  @IsInt({ message: 'Enter a whole number of communities.' })
  @Min(2)
  @Max(MAX_COMMUNITIES_PER_OWNER, { message: `You can ask for at most ${MAX_COMMUNITIES_PER_OWNER} communities.` })
  requested: number;

  @ApiProperty({ example: 'One community per house for our 6 school houses.', maxLength: 500 })
  @Transform(trim)
  @IsString()
  @Length(10, 500, { message: 'Explain why you need more communities in 10 to 500 characters.' })
  reason: string;
}

export const ADMIN_APPEAL_STATUS = ['pending', 'all'] as const;

export class AdminQuotaAppealsQueryDto {
  @ApiPropertyOptional({ enum: ADMIN_APPEAL_STATUS, default: 'pending' })
  @IsOptional()
  @IsIn([...ADMIN_APPEAL_STATUS])
  status?: (typeof ADMIN_APPEAL_STATUS)[number];
}

export class ReviewCommunityQuotaDto {
  @ApiProperty({ enum: ['approve', 'reject'] })
  @IsIn(['approve', 'reject'], { message: 'Choose approve or reject.' })
  decision: 'approve' | 'reject';

  @ApiPropertyOptional({ description: 'Communities to allow; defaults to what the organiser asked for.', minimum: 2, maximum: MAX_COMMUNITIES_PER_OWNER })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(MAX_COMMUNITIES_PER_OWNER)
  approvedLimit?: number;

  @ApiPropertyOptional({ description: 'Shown to the organiser.', maxLength: 300 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300, { message: 'The note can be at most 300 characters.' })
  note?: string;
}

/** appeals = open member-limit requests; appeal-history = every community that ever asked (open or decided). */
export const ADMIN_COMMUNITY_FILTERS = ['all', 'appeals', 'appeal-history', 'frozen', 'deleted'] as const;

export class AdminCommunitiesQueryDto {
  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  q?: string;

  @ApiPropertyOptional({ enum: ADMIN_COMMUNITY_FILTERS, default: 'all' })
  @IsOptional()
  @IsIn([...ADMIN_COMMUNITY_FILTERS])
  filter?: (typeof ADMIN_COMMUNITY_FILTERS)[number];

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  page?: number;
}

export class ReviewLimitAppealDto {
  @ApiProperty({ enum: ['approve', 'reject'] })
  @IsIn(['approve', 'reject'], { message: 'Choose approve or reject.' })
  decision: 'approve' | 'reject';

  @ApiPropertyOptional({ description: 'Seats to grant; defaults to what the owner asked for.', minimum: 2, maximum: MAX_COMMUNITY_LIMIT })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(MAX_COMMUNITY_LIMIT)
  approvedLimit?: number;

  @ApiPropertyOptional({ description: 'Shown to the owner.', maxLength: 300 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300, { message: 'The note can be at most 300 characters.' })
  note?: string;
}

/** Why an admin freezes or deletes a community (shown to its owner). */
export class ModerateCommunityDto {
  @ApiProperty({ example: 'Repeated spam in the group chat.', maxLength: 300 })
  @Transform(trim)
  @IsString()
  @Length(3, 300, { message: 'Give a reason in 3 to 300 characters.' })
  reason: string;
}

/** Owner makes a member an admin, or dismisses an admin. */
export class SetMemberRoleDto {
  @ApiProperty({ enum: ['ADMIN', 'MEMBER'] })
  @IsIn(['ADMIN', 'MEMBER'], { message: 'Choose admin or member.' })
  role: 'ADMIN' | 'MEMBER';
}
