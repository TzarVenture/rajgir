import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { VENDOR_PRODUCT_KINDS } from '../../../common/constants/vendors';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** One product a vendor will sell (create, or edit with every field optional). */
export class VendorProductDto {
  @ApiProperty({ example: 'Masala chai (150 ml)' })
  @Transform(trim)
  @IsString()
  @Length(2, 120)
  name: string;

  @ApiProperty({ example: 'Freshly brewed with ginger, served in kulhads.' })
  @Transform(trim)
  @IsString()
  @Length(3, 600)
  description: string;

  @ApiProperty({ enum: VENDOR_PRODUCT_KINDS })
  @IsIn(VENDOR_PRODUCT_KINDS as unknown as string[])
  kind: string;

  @ApiPropertyOptional({ description: 'Lowest selling price in ₹' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  priceMin?: number | null;

  @ApiPropertyOptional({ description: 'Highest selling price in ₹' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  priceMax?: number | null;
}

export class UpdateVendorProductDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(3, 600)
  description?: string;

  @ApiPropertyOptional({ enum: VENDOR_PRODUCT_KINDS })
  @IsOptional()
  @IsIn(VENDOR_PRODUCT_KINDS as unknown as string[])
  kind?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  priceMin?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  priceMax?: number | null;
}

export class SubmitVendorProductsDto {
  @ApiPropertyOptional({ description: 'A released stall to reserve while the organisers review the list.' })
  @IsOptional()
  @IsUUID()
  stallId?: string;
}

export class VendorMessageDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @Length(1, 2000)
  body: string;
}

export class StaffVendorMessageDto extends VendorMessageDto {
  @ApiPropertyOptional({ description: 'A note only staff can see.' })
  @IsOptional()
  @IsBoolean()
  internal?: boolean;
}

export class ProductDecisionDto {
  @ApiProperty()
  @IsUUID()
  id: string;

  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] })
  @IsIn(['APPROVED', 'REJECTED'])
  status: 'APPROVED' | 'REJECTED';

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class ReviewVendorProductsDto {
  @ApiProperty({ enum: ['APPROVE', 'CHANGES', 'REJECT'] })
  @IsIn(['APPROVE', 'CHANGES', 'REJECT'])
  decision: 'APPROVE' | 'CHANGES' | 'REJECT';

  @ApiPropertyOptional({ description: 'Required when asking for changes or rejecting.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiPropertyOptional({ type: [ProductDecisionDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => ProductDecisionDto)
  items?: ProductDecisionDto[];

  @ApiPropertyOptional({ description: 'The list version the reviewer saw (productsUpdatedAt).' })
  @IsOptional()
  @IsISO8601()
  version?: string;
}

/** Vendor expresses interest in a specific stall, choosing products from their catalog. */
export class CreateStallInterestDto {
  @ApiProperty({ type: [String], description: 'IDs of catalog products to sell at this stall.' })
  @IsArray()
  @ArrayMaxSize(40)
  @IsUUID('all', { each: true })
  productIds: string[];

  @ApiPropertyOptional({ description: 'Optional note to the organisers about your setup or requirements.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(400)
  note?: string;
}

/** Vendor cancels a confirmed/paid stall (no refund). */
export class CancelStallBookingDto {
  @ApiPropertyOptional({ description: 'Reason for cancelling this booked stall.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  reason?: string;
}

/** Vendor appeals for permission to hold/apply for more than 2 stalls. */
export class CreateStallAppealDto {
  @ApiProperty({ example: 4, description: 'Requested total stall limit (must be greater than current limit).' })
  @Type(() => Number)
  @IsInt()
  @Min(3)
  @Max(20)
  requestedLimit: number;

  @ApiProperty({ example: 'We operate two separate food counters and one merchandise counter.' })
  @Transform(trim)
  @IsString()
  @Length(10, 500)
  reason: string;
}

/** Admin approves, asks for changes, or rejects a vendor's stall interest request. */
export class ReviewStallInterestDto {
  @ApiProperty({ enum: ['APPROVE', 'CHANGES', 'REJECT'] })
  @IsIn(['APPROVE', 'CHANGES', 'REJECT'])
  decision: 'APPROVE' | 'CHANGES' | 'REJECT';

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(400)
  note?: string;
}

/** Admin reviews an extra-stall appeal. */
export class ReviewStallAppealDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] })
  @IsIn(['APPROVE', 'REJECT'])
  decision: 'APPROVE' | 'REJECT';

  @ApiPropertyOptional({ description: 'Limit to grant when approving (defaults to the requested limit).' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(50)
  approvedLimit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(400)
  note?: string;
}

/** Admin requests a document from a vendor (FSSAI, ID proof, trade licence, etc.). */
export class RequestVendorDocumentDto {
  @ApiProperty({ example: 'FSSAI Certificate' })
  @Transform(trim)
  @IsString()
  @Length(2, 120)
  title: string;

  @ApiPropertyOptional({ example: 'Please upload a valid 2026–27 FSSAI registration copy.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(400)
  description?: string;
}

/** Admin verifies or rejects a requested document uploaded by a vendor. */
export class ReviewVendorDocumentDto {
  @ApiProperty({ enum: ['VERIFY', 'REJECT'] })
  @IsIn(['VERIFY', 'REJECT'])
  decision: 'VERIFY' | 'REJECT';

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(400)
  note?: string;
}

/** Admin moves a paid vendor from one stall to another without a new payment. */
export class MoveVendorStallDto {
  @ApiProperty({ description: 'Target available stall ID.' })
  @IsUUID()
  targetStallId: string;

  @ApiPropertyOptional({ example: 'Layout update near East Gate' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  reason?: string;
}
