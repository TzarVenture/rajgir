import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ANALYTICS_RANGES, DEFAULT_ANALYTICS_RANGE, type AnalyticsRangePreset } from '../payment-analytics';

/**
 * Request bodies of the staff-only admin API. Previously these routes took `body: any`, which the
 * global ValidationPipe cannot check: missing fields crashed with 500s and unknown fields reached
 * Prisma. Every field is now declared, typed and bounded.
 */

export const DECISIONS = ['approve', 'reject'] as const;
export type Decision = (typeof DECISIONS)[number];
export const APPLICATION_TYPES = ['corporate', 'school', 'sponsor', 'vendor', 'tourism'] as const;
export type ApplicationType = (typeof APPLICATION_TYPES)[number];
export const APPEAL_TYPES = ['team', 'corporate', 'school'] as const;
export type AppealType = (typeof APPEAL_TYPES)[number];
export const PAYMENT_STATUSES = ['CAPTURED', 'PENDING', 'REFUNDED'] as const;
export const TICKET_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED'] as const;

export class ListQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 500, default: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}

export const USER_STATUSES = ['ACTIVE', 'PENDING_ONBOARDING', 'PENDING_APPROVAL', 'SUSPENDED'] as const;
export const ADMIN_CREATABLE_ROLES = [
  'RUNNER',
  'VOLUNTEER',
  'INFLUENCER',
  'TEAM_CAPTAIN',
  'CORPORATE_MANAGER',
  'SCHOOL_COORDINATOR',
  'SPONSOR',
  'VENDOR',
  'TOURISM_PARTNER',
] as const;

export class UserStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'] })
  @IsIn(['ACTIVE', 'SUSPENDED'])
  status: 'ACTIVE' | 'SUSPENDED';
}

export class CreateAdminUserDto {
  @ApiProperty({ example: 'Aarav' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  firstName: string;

  @ApiProperty({ example: 'Kumar' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  lastName: string;

  @ApiProperty({ example: 'admin2@rajgirmarathon.com' })
  @IsEmail()
  @MaxLength(128)
  email: string;

  @ApiPropertyOptional({ example: '9876543210' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @ApiProperty({ example: 'StrongPass123!' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password: string;

  @ApiPropertyOptional({ enum: ADMIN_CREATABLE_ROLES })
  @IsOptional()
  @IsIn(ADMIN_CREATABLE_ROLES)
  role?: (typeof ADMIN_CREATABLE_ROLES)[number];

  @ApiPropertyOptional({ example: 'Operations Admin' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  designation?: string;
}

export class UpdateAdminUserDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  lastName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(128)
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @ApiPropertyOptional({ enum: ADMIN_CREATABLE_ROLES })
  @IsOptional()
  @IsIn(ADMIN_CREATABLE_ROLES)
  role?: (typeof ADMIN_CREATABLE_ROLES)[number];

  @ApiPropertyOptional({ enum: USER_STATUSES })
  @IsOptional()
  @IsIn(USER_STATUSES)
  status?: (typeof USER_STATUSES)[number];
}

export class DecisionDto {
  @ApiProperty({ enum: DECISIONS })
  @IsIn(DECISIONS)
  decision: Decision;
}

export class QuotaAppealDecisionDto extends DecisionDto {
  @ApiPropertyOptional({ description: 'Approved runner limit (defaults to the requested one); must be over 50', minimum: 51, maximum: 100000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(51)
  @Max(100000)
  approvedQuota?: number;
}

/** Approve or reject a volunteer re-appeal; a rejection can carry a reason the volunteer sees. */
export class VolunteerAppealDecisionDto extends DecisionDto {
  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class RunnerAppealDecisionDto extends DecisionDto {
  @ApiPropertyOptional({ description: 'Hours the personal registration window stays open (default 48h)', minimum: 1, maximum: 720 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(720)
  hoursValid?: number;

  @ApiPropertyOptional({ description: 'Optional note for the runner' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class UpsertEventCategoryDto {
  @ApiPropertyOptional({ description: 'Existing category ID when editing (allows changing distance)' })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ example: '21.1 KM' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  distance: string;

  @ApiProperty({ example: 'Half Marathon' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  title: string;

  @ApiProperty({ example: 1400 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  fee: number;

  @ApiProperty({ example: 18 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  minAge: number;

  @ApiProperty({ example: '05:30' })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Start time must be HH:MM (24-hour).' })
  startTime: string;

  @ApiProperty({ example: 210 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24 * 60)
  cutoffMinutes: number;

  @ApiProperty({ example: 2500 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  capacity: number;

  @ApiProperty()
  @IsBoolean()
  isTimed: boolean;

  @ApiProperty()
  @IsBoolean()
  isActive: boolean;

  @ApiPropertyOptional({
    nullable: true,
    example: '2027-01-01T10:00:00+05:30',
    description: 'When registration opens (ISO 8601). Null = open as soon as the category is active. Omit to keep the current value.',
  })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'Registration opening must be a date and time.' })
  registrationOpensAt?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    example: '2027-10-31T23:59:00+05:30',
    description: 'When registration closes (ISO 8601). Null = stays open until paused or full. Omit to keep the current value.',
  })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'Registration closing must be a date and time.' })
  registrationClosesAt?: string | null;

  // Race location (start point). Absent = keep; null or "" = clear.
  @ApiPropertyOptional({ nullable: true, maxLength: 120, example: 'Rajgir Sports Complex, Gate 2' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  locationName?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 500, example: 'Enter by Gate 2 next to the bus stand.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  locationDirections?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    maxLength: 2000,
    example: 'https://maps.app.goo.gl/AbCdEf123',
    description: 'Google Maps link (or "lat, lng"). When latitude and longitude are not sent, they are read from this link.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  mapsLink?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 25.0321 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 7 }, { message: 'Latitude must be a number.' })
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 85.4199 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 7 }, { message: 'Longitude must be a number.' })
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @ApiPropertyOptional({ example: 300, description: 'A runner within this many metres of the location counts as arrived.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(50)
  @Max(5000)
  checkInRadiusM?: number;

  @ApiPropertyOptional({ nullable: true, maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  terrain?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string | null;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(160, { each: true })
  perks?: string[];
}

export class CreatePaymentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  registrationNumber?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  payerName: string;

  @ApiProperty()
  @IsEmail()
  @MaxLength(160)
  payerEmail: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  distance?: string;

  @ApiProperty({ example: 1400 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  amount: number;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  gstAmount?: number;

  @ApiPropertyOptional({ example: 'UPI' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  method?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  referenceCode?: string;

  @ApiPropertyOptional({ enum: PAYMENT_STATUSES })
  @IsOptional()
  @IsIn(PAYMENT_STATUSES)
  status?: (typeof PAYMENT_STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;
}

export class UpdatePaymentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  registrationNumber?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  payerName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  payerEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  distance?: string | null;

  @ApiPropertyOptional({ example: 1400 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  amount?: number;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  gstAmount?: number;

  @ApiPropertyOptional({ example: 'UPI' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  method?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  referenceCode?: string | null;

  @ApiPropertyOptional({ enum: PAYMENT_STATUSES })
  @IsOptional()
  @IsIn(PAYMENT_STATUSES)
  status?: (typeof PAYMENT_STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;
}

export class PaymentStatusDto {
  @ApiProperty({ enum: PAYMENT_STATUSES })
  @IsIn(PAYMENT_STATUSES)
  status: (typeof PAYMENT_STATUSES)[number];
}

/** GET /admin/payments/analytics: a preset range, or a custom from/to pair (India-time calendar days). */
export class PaymentAnalyticsQueryDto {
  @ApiPropertyOptional({ enum: ANALYTICS_RANGES, default: DEFAULT_ANALYTICS_RANGE, description: 'Ignored when from/to are given.' })
  @IsOptional()
  @IsIn(ANALYTICS_RANGES)
  range?: AnalyticsRangePreset;

  @ApiPropertyOptional({ example: '2026-11-01', description: 'First day included (YYYY-MM-DD, India time). Needs `to`.' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from must be a date (YYYY-MM-DD)' })
  from?: string;

  @ApiPropertyOptional({ example: '2026-11-30', description: 'Last day included (YYYY-MM-DD, India time). Needs `from`.' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to must be a date (YYYY-MM-DD)' })
  to?: string;
}

export class CreateMediaDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title: string;

  @ApiProperty({ example: 'PHOTO' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  category: string;

  @ApiProperty({ example: 'https://example.com/photo.jpg' })
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { message: 'Enter a full http(s) link.' })
  @MaxLength(500)
  url: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  caption?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;
}

export class MediaVisibilityDto {
  @ApiProperty()
  @IsBoolean()
  isPublished: boolean;
}

export class UpsertCmsBlockDto {
  @ApiProperty({ example: 'hero-announcement' })
  @Matches(/^[a-z0-9-]{1,80}$/, { message: 'Slug may only contain lowercase letters, numbers and dashes.' })
  slug: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title: string;

  @ApiProperty({ example: 'HOMEPAGE' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  section: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(20000)
  content: string;

  @ApiProperty()
  @IsBoolean()
  isPublished: boolean;
}

/** Channels an admin broadcast can use today. */
export const BROADCAST_CHANNELS = ['IN_APP'];

export class CreateNotificationDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title: string;

  /** In-app only for now: email, SMS and WhatsApp need a delivery provider first. */
  @ApiProperty({ enum: BROADCAST_CHANNELS })
  @IsIn(BROADCAST_CHANNELS, { message: 'Only in-app broadcasts are available right now.' })
  channel: string;

  @ApiProperty({ enum: ['ALL_RUNNERS', 'RUNNERS_AWAITING_RACE', 'VOLUNTEERS', 'ALL_USERS'] })
  @IsIn(['ALL_RUNNERS', 'RUNNERS_AWAITING_RACE', 'VOLUNTEERS', 'ALL_USERS'])
  audience: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  message: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  sendNow?: boolean;
}

export class CreateSupportTicketDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  requesterName: string;

  @ApiProperty()
  @IsEmail()
  @MaxLength(160)
  requesterEmail: string;

  @ApiProperty({ example: 'GENERAL' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  category: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  subject: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  message: string;

  @ApiPropertyOptional({ enum: ['LOW', 'NORMAL', 'HIGH', 'URGENT'] })
  @IsOptional()
  @IsIn(['LOW', 'NORMAL', 'HIGH', 'URGENT'])
  priority?: string;
}

/** Only the fields sent are changed (previously an absent field wiped the stored value). */
export class UpdateSupportTicketDto {
  @ApiPropertyOptional({ enum: TICKET_STATUSES })
  @IsOptional()
  @IsIn(TICKET_STATUSES)
  status?: (typeof TICKET_STATUSES)[number];

  @ApiPropertyOptional({ description: 'Empty string clears the assignee' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  assignedTo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  resolutionNote?: string;
}

export class UpdateAdminPermissionsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  designation?: string;

  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() canManageRunners?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() canAllotBibs?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() canManageVolunteers?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() canManageInfluencers?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() canManageGroups?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() canManagePartners?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() canManageIncidents?: boolean;
}

export class UpsertSettingDto {
  @ApiProperty({ example: 'race_date' })
  @Matches(/^[a-z0-9_]{1,80}$/, { message: 'Key may only contain lowercase letters, numbers and underscores.' })
  key: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  value: string;

  @ApiPropertyOptional({ example: 'EVENT' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;
}

export const SPONSOR_REVIEW_DECISIONS = ['approve', 'discuss', 'reject'] as const;

/** Approve or reject an application, with an optional note to the applicant. "discuss" is for sponsor applications only. */
export const APPLICATION_DECISIONS = ['approve', 'reject', 'discuss'] as const;
export type ApplicationDecision = (typeof APPLICATION_DECISIONS)[number];

export class ApplicationDecisionDto {
  @ApiProperty({ enum: APPLICATION_DECISIONS })
  @IsIn(APPLICATION_DECISIONS)
  decision: ApplicationDecision;

  @ApiPropertyOptional({ maxLength: 500, description: 'Shown to the applicant (e.g. the reason for a rejection)' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class SponsorSubmissionDecisionDto {
  @ApiProperty({ enum: SPONSOR_REVIEW_DECISIONS })
  @IsIn(SPONSOR_REVIEW_DECISIONS)
  decision: (typeof SPONSOR_REVIEW_DECISIONS)[number];

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ description: "The item's updatedAt as the admin saw it; a newer one is refused (409)" })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  version?: string;
}

export class UpdateNotificationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  body?: string;

  @ApiPropertyOptional({ enum: BROADCAST_CHANNELS })
  @IsOptional()
  @IsIn(BROADCAST_CHANNELS)
  channel?: (typeof BROADCAST_CHANNELS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  audience?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  scheduledAt?: string | null;
}
