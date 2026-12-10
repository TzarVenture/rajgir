import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RegisterSponsorDto {
  @ApiProperty({ example: 'Amrit Mineral Waters Ltd' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  brandName: string;

  @ApiProperty({ example: 'Beverages & Nutrition' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  industry: string;

  @ApiProperty({ example: 'Official Hydration Partner' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  tierInterest: string;

  @ApiProperty({ example: '₹10 Lakhs - ₹25 Lakhs' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  budgetBand: string;

  @ApiProperty({ example: 'https://amritwaters.in', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  brandWebsite?: string;

  @ApiProperty({ example: 'Branding across all 15 hydration stations and recovery zone', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  proposalDeliverables?: string;
}

