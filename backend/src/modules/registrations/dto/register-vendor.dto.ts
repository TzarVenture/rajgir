import { IsNotEmpty, IsOptional, IsString, IsBoolean, MaxLength, IsIn, Matches, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FSSAI_PATTERN, OTHER_VENDOR_CATEGORY, VENDOR_CATEGORIES, VENDOR_STALL_SIZES } from '../../../common/constants/vendors';

export class RegisterVendorDto {
  @ApiProperty({ example: 'Magadh Organic Food & Nutrition' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  businessName: string;

  @ApiProperty({ enum: VENDOR_CATEGORIES, example: 'Healthy Food & Refreshments' })
  @IsIn(VENDOR_CATEGORIES as readonly string[], { message: 'Choose a stall category from the list.' })
  stallCategory: string;

  @ApiPropertyOptional({ description: 'Required when stallCategory is "Other".', example: 'Yoga mats & accessories' })
  @ValidateIf((o: RegisterVendorDto) => o.stallCategory === OTHER_VENDOR_CATEGORY)
  @IsString()
  @IsNotEmpty({ message: 'Tell us what you will sell when you choose "Other".' })
  @MaxLength(64)
  categoryOther?: string;

  @ApiProperty({ enum: VENDOR_STALL_SIZES, example: 'Standard Expo Stall (3x3m)' })
  @IsIn(VENDOR_STALL_SIZES as readonly string[], { message: 'Choose a stall size from the list.' })
  stallSize: string;

  @ApiPropertyOptional({ example: '10014022002727', description: 'Required for food & drink vendors (14 digits).' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  @Matches(FSSAI_PATTERN, { message: 'An FSSAI number has exactly 14 digits.' })
  fssaiNumber?: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  electricPowerRequired: boolean;
}
