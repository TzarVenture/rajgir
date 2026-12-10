import { IsNotEmpty, IsOptional, IsString, IsBoolean, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RegisterVendorDto {
  @ApiProperty({ example: 'Magadh Organic Food & Nutrition' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  businessName: string;

  @ApiProperty({ example: 'Food & Refreshments' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  stallCategory: string;

  @ApiProperty({ example: 'Standard (3x3m)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  stallSize: string;

  @ApiProperty({ example: '10014022002727', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  fssaiNumber?: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  electricPowerRequired: boolean;
}

