import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { MAX_UNITS_PER_BOOKING, PACKAGE_KINDS } from '../tourism.rules';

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
}

export class UpdateTourismPackageDto extends PartialType(CreateTourismPackageDto) {}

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
