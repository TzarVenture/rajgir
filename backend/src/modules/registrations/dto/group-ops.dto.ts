import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
  IsIn,
  Matches,
} from 'class-validator';
import { VENDOR_CATEGORIES, VENDOR_STALL_SIZES } from '../../../common/constants/vendors';

export class AddManagedRunnerDto {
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

  @ApiProperty({ example: 'aarav.kumar@example.com' })
  @IsEmail()
  @IsNotEmpty()
  @MaxLength(128)
  email: string;

  @ApiProperty({ example: '9876543210' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  phone: string;

  @ApiProperty({ example: 'Rjg@8492Km' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  @ApiPropertyOptional({ example: '10 KM' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  categoryDistance?: string;

  @ApiProperty({ example: '2006-05-12' })
  @IsString()
  @IsNotEmpty()
  dateOfBirth: string;

  @ApiProperty({ example: 'Male' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(16)
  gender: string;

  @ApiProperty({ example: 'O+' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(8)
  bloodGroup: string;

  @ApiProperty({ example: 'M' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(8)
  tshirtSize: string;

  @ApiProperty({ example: 'AARAV K' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  bibName: string;

  @ApiProperty({ example: 'Sunita Devi' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  emergencyName: string;

  @ApiProperty({ example: 'Parent / Guardian' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  emergencyRelation: string;

  @ApiProperty({ example: '9876543211' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(15)
  emergencyPhone: string;

  @ApiPropertyOptional({ example: 'None' })
  @IsOptional()
  @IsString()
  medicalNotes?: string;

  @ApiProperty({ example: 'Rajgir' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  city: string;

  @ApiProperty({ example: 'Bihar' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  state: string;

  @ApiProperty({ example: '803116' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  pincode: string;

  @ApiPropertyOptional({ example: '0:58' })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  estimatedFinishTime?: string;
}

export class UpdateManagedRunnerDto {
  @IsOptional() @IsString() @MaxLength(64) firstName?: string;
  @IsOptional() @IsString() @MaxLength(64) lastName?: string;
  @IsOptional() @IsString() @MaxLength(20) phone?: string;
  @IsOptional() @IsString() @MaxLength(16) categoryDistance?: string;
  @IsOptional() @IsString() dateOfBirth?: string;
  @IsOptional() @IsString() @MaxLength(16) gender?: string;
  @IsOptional() @IsString() @MaxLength(8) bloodGroup?: string;
  @IsOptional() @IsString() @MaxLength(8) tshirtSize?: string;
  @IsOptional() @IsString() @MaxLength(20) bibName?: string;
  @IsOptional() @IsString() @MaxLength(64) emergencyName?: string;
  @IsOptional() @IsString() @MaxLength(32) emergencyRelation?: string;
  @IsOptional() @IsString() @MaxLength(15) emergencyPhone?: string;
  @IsOptional() @IsString() medicalNotes?: string;
  @IsOptional() @IsString() @MaxLength(64) city?: string;
  @IsOptional() @IsString() @MaxLength(64) state?: string;
  @IsOptional() @IsString() @MaxLength(10) pincode?: string;
  @IsOptional() @IsString() @MaxLength(8) estimatedFinishTime?: string;
}

export class BulkAddManagedRunnersDto {
  @ApiProperty({ type: [AddManagedRunnerDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => AddManagedRunnerDto)
  runners: AddManagedRunnerDto[];
}

export class SubmitQuotaAppealDto {
  @ApiProperty({ example: 120 })
  @IsInt()
  @Min(51)
  @Max(5000)
  requestedQuota: number;

  @ApiProperty({ example: 'Our school has 120 high-school students participating in the 5K and 10K.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;
}

export class UpdateGroupProfileDto {
  @ApiProperty({ example: 'Rahul' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  firstName: string;

  @ApiProperty({ example: 'Verma' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  lastName: string;

  @ApiPropertyOptional({ example: '9876543210' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @ApiPropertyOptional({ example: 'Patna Striders' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  organizationName?: string;

  @ApiPropertyOptional({ example: 'Rajgir' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  city?: string;

  @ApiPropertyOptional({ example: 'Notes or CSR focus' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  gstin?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  billingAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  teacherInCharge?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  teacherDesignation?: string;
}

export class UpdatePartnerProfileDto {
  @ApiProperty({ example: 'Anita' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  firstName: string;

  @ApiProperty({ example: 'Singh' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  lastName: string;

  @ApiPropertyOptional({ example: '9876543210' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @ApiPropertyOptional({ example: 'Nalanda Heritage Resort' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  businessName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  brandWebsite?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  proposalDeliverables?: string;

  @ApiPropertyOptional({ description: 'Empty string clears it (not allowed for food vendors).' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  @Matches(/^(\d{14})?$/, { message: 'An FSSAI number has exactly 14 digits.' })
  fssaiNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  electricPowerRequired?: boolean;

  @ApiPropertyOptional({ enum: VENDOR_CATEGORIES })
  @IsOptional()
  @IsIn(VENDOR_CATEGORIES as readonly string[], { message: 'Choose a stall category from the list.' })
  stallCategory?: string;

  @ApiPropertyOptional({ description: 'Used when stallCategory is "Other".' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  categoryOther?: string;

  @ApiPropertyOptional({ enum: VENDOR_STALL_SIZES })
  @IsOptional()
  @IsIn(VENDOR_STALL_SIZES as readonly string[], { message: 'Choose a stall size from the list.' })
  stallSize?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  location?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  distanceFromStartLine?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  inventoryCapacity?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  discountOffering?: string;
}

export class CreateSponsorOfferDto {
  @ApiProperty({ example: 'Hydration Support at KM 10 & KM 15' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  title: string;

  @ApiProperty({ example: 'Hydration & Nutrition' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  offerCategory: string;

  @ApiProperty({ example: 'We will supply 2,000 electrolyte bottles and 4 branded coolers.' })
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  @MaxLength(2000)
  description: string;

  @ApiPropertyOptional({ example: '₹1,50,000 / 2,000 units' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  estimatedValue?: string;
}

export class UpdateSponsorOfferDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  offerCategory?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  estimatedValue?: string;
}

export class CreateSponsorGiveawayDto {
  @ApiProperty({ example: 'Energy Gel Pack in Runner Kit' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  title: string;

  @ApiProperty({ example: 'KIT_BAG' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(48)
  distributionChannel: string;

  @ApiProperty({ example: '1,500 units' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  quantity: string;

  @ApiPropertyOptional({ example: 'All 21.1 KM & 42.2 KM runners' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  targetAudience?: string;

  @ApiProperty({ example: 'Sealed single-serve energy gel packet for race-day kits.' })
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  @MaxLength(2000)
  description: string;

  @ApiPropertyOptional({ example: 'RAJGIR20' })
  @IsOptional()
  @IsString()
  @MaxLength(48)
  couponCode?: string;
}

export class UpdateSponsorGiveawayDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(48)
  distributionChannel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  quantity?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  targetAudience?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(48)
  couponCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
