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
