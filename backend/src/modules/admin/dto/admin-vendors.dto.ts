import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min, IsISO8601 } from 'class-validator';
import { VENDOR_CATEGORIES, VENDOR_STALL_SIZES } from '../../../common/constants/vendors';

/**
 * Give a vendor a stall by hand (complimentary or paid offline). The stall comes from the same inventory the
 * marketplace sells from: an existing stall number must be free; a new number is added to the inventory.
 */
export class AllocateVendorStallDto {
  @ApiProperty({ example: 'A-12' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  stallNumber: string;

  @ApiPropertyOptional({ example: 'Main Expo Hall', description: 'Zone for a NEW stall number (ignored for an existing stall).' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  expoZone?: string | null;

  @ApiPropertyOptional({ example: 5000, description: 'Required for a NEW stall number (its list price; not charged now).' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  fee?: number;

  @ApiPropertyOptional({ example: '14 Jan 2027, 10:00 AM – 01:00 PM' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  moveInSlot?: string | null;

  @ApiPropertyOptional({ example: 'Near East Gate entrance, 220V drop included' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  adminNotes?: string | null;
}

export class ReleaseExpoStallsDto {
  @ApiProperty({ example: ['1110', '2231', '1902'] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(32, { each: true })
  stallNumbers: string[];

  @ApiProperty({ example: 'Main Expo Hall' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  expoZone: string;

  @ApiProperty({ enum: VENDOR_STALL_SIZES })
  @IsIn(VENDOR_STALL_SIZES as readonly string[], { message: 'Choose a stall size from the list.' })
  stallSize: string;

  @ApiPropertyOptional({ enum: VENDOR_CATEGORIES, description: 'Leave empty for any category.' })
  @IsOptional()
  @IsIn([...VENDOR_CATEGORIES, '', null], { message: 'Choose a category from the list, or leave it open to all.' })
  allowedCategory?: string | null;

  @ApiProperty({ example: 5000 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  fee: number;

  @ApiPropertyOptional({ example: '14 Jan 2027, 10:00 AM – 06:00 PM' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  moveInSlot?: string | null;

  @ApiPropertyOptional({ example: 'Includes 1 table, 2 chairs, 220V socket' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;

  @ApiPropertyOptional({ example: 500, description: 'Electricity add-on in ₹ (incl. GST) for vendors who need power. 0 = free; null = no power point.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  powerFee?: number | null;

  @ApiPropertyOptional({ description: 'Optional race category ID this stall is tied to.' })
  @IsOptional()
  @IsUUID()
  raceCategoryId?: string | null;

  @ApiPropertyOptional({ example: 'Incl. 18% GST', description: 'Optional GST transparency note.' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  gstNote?: string | null;

  @ApiPropertyOptional({ example: 'https://maps.google.com/?q=25.0258,85.4211', description: 'Optional Google Maps link or lat,lng coordinates.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  mapsLink?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @Min(-180)
  @Max(180)
  longitude?: number | null;
}

/** Edit one stall. Rate, size, zone, category and number can change only while no vendor owns it. */
export class UpdateExpoStallDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  stallNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  expoZone?: string;

  @ApiPropertyOptional({ enum: VENDOR_STALL_SIZES })
  @IsOptional()
  @IsIn(VENDOR_STALL_SIZES as readonly string[], { message: 'Choose a stall size from the list.' })
  stallSize?: string;

  @ApiPropertyOptional({ enum: VENDOR_CATEGORIES, description: 'Empty or null opens it to every category.' })
  @IsOptional()
  @IsIn([...VENDOR_CATEGORIES, '', null], { message: 'Choose a category from the list, or leave it open to all.' })
  allowedCategory?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  fee?: number;

  @ApiPropertyOptional({ example: 500, description: 'Electricity add-on in ₹ (incl. GST) for vendors who need power. 0 = free; null = no power point.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  powerFee?: number | null;

  @ApiPropertyOptional({ description: 'Optional race category ID this stall is tied to.' })
  @IsOptional()
  @IsUUID()
  raceCategoryId?: string | null;

  @ApiPropertyOptional({ example: 'Incl. 18% GST' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  gstNote?: string | null;

  @ApiPropertyOptional({ example: 'https://maps.google.com/?q=25.0258,85.4211' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  mapsLink?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  moveInSlot?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;

  @ApiPropertyOptional({ description: 'The stall version the editor saw (updatedAt).' })
  @IsOptional()
  @IsISO8601()
  version?: string;
}

export class ExpoStallStatusDto {
  @ApiProperty({ enum: ['AVAILABLE', 'DISABLED'] })
  @IsIn(['AVAILABLE', 'DISABLED'])
  status: 'AVAILABLE' | 'DISABLED';
}

/** Take a stall back from its vendor; refund=true flags the vendor's paid stall orders as REFUND_DUE. */
export class UnassignStallDto {
  @ApiProperty()
  @IsBoolean()
  refund: boolean;

  @ApiPropertyOptional({ example: 'Vendor cancelled' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class MarkRefundedDto {
  @ApiProperty({ example: 'rfnd_NX8a1b2c3d', description: 'Refund id from the Razorpay dashboard (or bank reference).' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  reference: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class VendorComplianceDto {
  @ApiProperty()
  @IsBoolean()
  verified: boolean;

  @ApiPropertyOptional({ example: 'FSSAI certificate valid till 2028' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class SetVendorStallLimitDto {
  @ApiProperty({ example: 4, description: 'Maximum active stall interests + confirmed stalls allowed (1 to 50).' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  maxStallLimit: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}
