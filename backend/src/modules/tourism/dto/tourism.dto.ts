import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  MAX_UNITS_PER_BOOKING,
  PACKAGE_KINDS,
  PACKAGE_REPORT_ACTIONS,
  PACKAGE_REPORT_CATEGORIES,
  REPORT_ACTIONS,
  type PackageReportAction,
  type PackageReportCategory,
  type ReportAction,
  TOURISM_AMENITIES,
} from '../tourism.rules';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MESSAGE = 'Use the date format YYYY-MM-DD.';

/** A partner's package. Cross-field rules (dates in order, nights) are checked in tourism.rules.packageProblem. */
export class CreateTourismPackageDto {
  @ApiProperty({ enum: PACKAGE_KINDS })
  @IsIn(PACKAGE_KINDS as unknown as string[])
  kind!: string;

  @ApiProperty({ example: 'Deluxe room near the Stupa' })
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title!: string;

  @ApiProperty({ example: 'Air-conditioned double room, 1.2 km from the start line.' })
  @IsString()
  @MinLength(10)
  @MaxLength(280)
  summary!: string;

  @ApiProperty()
  @IsString()
  @MinLength(20)
  @MaxLength(4000)
  description!: string;

  @ApiProperty({ type: [String], example: ['Breakfast', 'Race-morning shuttle'] })
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  includes!: string[];

  @ApiPropertyOptional({ enum: TOURISM_AMENITIES, isArray: true, example: ['AC', 'WIFI', 'BREAKFAST'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TOURISM_AMENITIES.length)
  @IsIn(TOURISM_AMENITIES as unknown as string[], { each: true })
  amenities?: string[];

  @ApiProperty({ example: 3500, description: 'Rupees: per room per night (stays), per person (packages) or per seat.' })
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  priceInr!: number;

  @ApiProperty({ example: 10, description: 'Discount for runners with a paid registration (0 to 90).' })
  @IsInt()
  @Min(0)
  @Max(90)
  runnerDiscountPct!: number;

  @ApiProperty({ example: 12, description: 'Rooms or places that can be sold for each date.' })
  @IsInt()
  @Min(1)
  @Max(1000)
  capacityPerDay!: number;

  @ApiPropertyOptional({ example: 100, description: 'Optional hard limit on total slots sold across all dates combined.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  totalCapacity?: number | null;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1)
  @Max(20)
  maxGuestsPerUnit!: number;

  @ApiProperty({ example: 0, description: 'Packages only: nights included (0 for a day package).' })
  @IsInt()
  @Min(0)
  @Max(14)
  durationNights!: number;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  @Max(30)
  minNights!: number;

  @ApiProperty({ example: 4 })
  @IsInt()
  @Min(1)
  @Max(30)
  maxNights!: number;

  @ApiProperty({ example: '2027-11-19' })
  @Matches(DAY, { message: DAY_MESSAGE })
  availableFrom!: string;

  @ApiProperty({ example: '2027-11-23' })
  @Matches(DAY, { message: DAY_MESSAGE })
  availableTo!: string;

  @ApiProperty({ example: 'Free cancellation until 7 days before arrival; 50% refund after that.' })
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  cancellationPolicy!: string;

  @ApiProperty({ example: 'https://maps.app.goo.gl/example123', description: 'Google Maps link to the destination or property.' })
  @IsString()
  @MinLength(1, { message: 'Enter a Google Maps link for this package.' })
  @MaxLength(500, { message: 'Google Maps link must be 500 characters or fewer.' })
  mapsUrl!: string;
}

export class UpdateTourismPackageDto extends PartialType(CreateTourismPackageDto) {
  @ApiPropertyOptional({ description: 'updatedAt of the package as the editor last saw it; a newer save makes this one fail with 409.' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  version?: string;
}

export class CreateTourismBookingDto {
  @ApiProperty()
  @IsUUID()
  packageId!: string;

  @ApiProperty({ example: '2027-11-20', description: 'Check-in, or the date of the tour / transfer / package start.' })
  @Matches(DAY, { message: DAY_MESSAGE })
  startDate!: string;

  @ApiPropertyOptional({ example: '2027-11-22', description: 'Stays only: check-out date.' })
  @IsOptional()
  @Matches(DAY, { message: DAY_MESSAGE })
  endDate?: string;

  @ApiProperty({ example: 1, description: 'Rooms (stays) or places (everything else).' })
  @IsInt()
  @Min(1)
  @Max(MAX_UNITS_PER_BOOKING)
  units!: number;

  @ApiPropertyOptional({ example: 2, description: 'Stays only: number of guests.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_UNITS_PER_BOOKING * 20)
  guests?: number;

  @ApiProperty({ example: 'Asha Verma' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  guestName!: string;

  @ApiProperty({ example: '9876543210' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(16)
  guestPhone!: string;

  @ApiPropertyOptional({ example: 'Arriving late on Friday.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  specialRequests?: string;
}

export class BookingNoteDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class RequiredReasonDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export const PACKAGE_DECISIONS = ['approve', 'reject', 'hide'] as const;
export type PackageDecision = (typeof PACKAGE_DECISIONS)[number];

export class ReviewTourismPackageDto {
  @ApiProperty({ enum: PACKAGE_DECISIONS })
  @IsIn(PACKAGE_DECISIONS as unknown as string[])
  decision!: PackageDecision;

  @ApiPropertyOptional({ description: 'Required when rejecting or hiding: shown to the partner.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @ApiPropertyOptional({ description: 'updatedAt of the package as the editor last saw it; a newer save makes this one fail with 409.' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  version?: string;
}

export class FeatureTourismPackageDto {
  @ApiProperty()
  @IsBoolean()
  featured!: boolean;
}

export class MarkTourismRefundedDto {
  @ApiProperty({ example: 'rfnd_29KkqU3qhYbWq1' })
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  reference!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class TourismBookingOrderDto {
  @ApiProperty()
  @IsUUID()
  bookingId!: string;
}

// ---------------------------------------------------------------- partner details and verification

/** Map pin and property-wide facilities. Send latitude and longitude as null to remove the pin. */
export class UpdateTourismPartnerDetailsDto {
  @ApiPropertyOptional({ enum: TOURISM_AMENITIES, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TOURISM_AMENITIES.length)
  @IsIn(TOURISM_AMENITIES as unknown as string[], { each: true })
  amenities?: string[];

  @ApiPropertyOptional({ example: 25.0302, nullable: true })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiPropertyOptional({ example: 85.4207, nullable: true })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-180)
  @Max(180)
  longitude?: number | null;
}

export class VerifyTourismPartnerDto {
  @ApiProperty({ description: 'true = verified; false = ask the partner to fix something (note required).' })
  @IsBoolean()
  verified!: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

// ---------------------------------------------------------------- staff edits

/** Staff correction of a package. Any field may change; the reason is shown to the partner and audited. */
export class AdminUpdateTourismPackageDto extends PartialType(CreateTourismPackageDto) {
  @ApiProperty({ example: 'Price corrected to match the partner\'s rate card.' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional({ description: 'updatedAt of the package as the editor last saw it; a newer save makes this one fail with 409.' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  version?: string;
}

/** Staff correction of a booking: dates, rooms, guests, price (unpaid only) and guest details. */
export class AdminEditTourismBookingDto {
  @ApiPropertyOptional({ description: 'updatedAt of the booking as staff last saw it; a newer change makes this edit fail with 409.' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  version?: string;

  @ApiPropertyOptional({ example: '2027-11-20' })
  @IsOptional()
  @Matches(DAY, { message: DAY_MESSAGE })
  startDate?: string;

  @ApiPropertyOptional({ example: '2027-11-22', description: 'Stays only: check-out date.' })
  @IsOptional()
  @Matches(DAY, { message: DAY_MESSAGE })
  endDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_UNITS_PER_BOOKING)
  units?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_UNITS_PER_BOOKING * 20)
  guests?: number;

  @ApiPropertyOptional({ description: 'Unpaid bookings only: rupees per unit (per room per night for stays).' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  unitPriceInr?: number;

  @ApiPropertyOptional({ description: 'Unpaid bookings only.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(90)
  discountPct?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  guestName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(16)
  guestPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  specialRequests?: string;

  @ApiProperty({ description: 'Shown to the guest and the partner, and kept in the audit log.' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

// ---------------------------------------------------------------- reviews

export class CreateTourismReviewDto {
  @ApiProperty({ minimum: 1, maximum: 5, example: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiPropertyOptional({ example: 'Clean rooms and the race-morning shuttle was on time.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;
}

/** A message in the conversation under a review (new or edited). */
export class TourismReviewReplyBodyDto {
  @ApiProperty({ minLength: 1, maxLength: 1000, example: 'Thank you for staying with us!' })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  body!: string;
}

/** "Report to the organisers" on a review or a reply. */
export class TourismReviewReportDto {
  @ApiProperty({ minLength: 3, maxLength: 500, example: 'Contains a phone number' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

/** Staff close a report, optionally acting on the reported content in the same step. */
export class ResolveTourismReviewReportDto {
  @ApiProperty({ enum: ['RESOLVED', 'DISMISSED'] })
  @IsIn(['RESOLVED', 'DISMISSED'])
  status!: 'RESOLVED' | 'DISMISSED';

  @ApiPropertyOptional({ enum: REPORT_ACTIONS, description: 'What to do with the reported content (default NONE).' })
  @IsOptional()
  @IsIn(REPORT_ACTIONS as unknown as string[])
  action?: ReportAction;

  @ApiPropertyOptional({ description: 'Shown to the guest when a review is hidden; kept with the report.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class TourismReviewVisibilityDto {
  @ApiProperty()
  @IsBoolean()
  hidden!: boolean;

  @ApiPropertyOptional({ description: 'Required when hiding: shown to the guest.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

// ---------------------------------------------------------------- package reports (full CRUD)

export class CreateTourismPackageReportDto {
  @ApiProperty({ enum: PACKAGE_REPORT_CATEGORIES, example: 'WRONG_PRICE_OR_LOCATION' })
  @IsIn(PACKAGE_REPORT_CATEGORIES as unknown as string[])
  category!: PackageReportCategory;

  @ApiProperty({ minLength: 3, maxLength: 500, example: 'The Google Maps link points to a different city.' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class UpdateTourismPackageReportDto {
  @ApiPropertyOptional({ enum: PACKAGE_REPORT_CATEGORIES })
  @IsOptional()
  @IsIn(PACKAGE_REPORT_CATEGORIES as unknown as string[])
  category?: PackageReportCategory;

  @ApiPropertyOptional({ minLength: 3, maxLength: 500 })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason?: string;
}

export class ResolveTourismPackageReportDto {
  @ApiProperty({ enum: ['RESOLVED', 'DISMISSED'] })
  @IsIn(['RESOLVED', 'DISMISSED'])
  status!: 'RESOLVED' | 'DISMISSED';

  @ApiPropertyOptional({ enum: PACKAGE_REPORT_ACTIONS, description: 'What to do with the reported package (default NONE).' })
  @IsOptional()
  @IsIn(PACKAGE_REPORT_ACTIONS as unknown as string[])
  action?: PackageReportAction;

  @ApiPropertyOptional({ maxLength: 300, description: 'Optional note shown to the reporter and partner (when hiding).' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}
