import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsArray,
  ValidateNested,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SignupAccountDto } from '../../runners/dto/create-runner.dto';

export class CreateVolunteerDto {
  // Name, email and mobile are not accepted here: they come from the signed-in account (users table).

  @ApiProperty({ example: 'L' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  tShirtSize: string;

  @ApiProperty({ example: 'Sunita Sharma' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  emergencyContactName: string;

  @ApiProperty({ example: '9876543211' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  emergencyContactPhone: string;

  @ApiPropertyOptional({ example: ['Pre-Event Expo', 'Race Day Morning'] })
  @IsOptional()
  @IsArray()
  availability?: string[];

  @ApiProperty({ example: 'Hydration Station' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  rolePreference: string;

  @ApiPropertyOptional({ example: 'Hindi, English' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  languagesSpoken?: string;

  @ApiPropertyOptional({ example: 'Vegetarian' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  dietaryRestrictions?: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  medicalCertification?: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  waiverAgreed: boolean;
}

export class RegisterVolunteerWithAccountDto {
  @ApiProperty({ type: () => SignupAccountDto })
  @ValidateNested()
  @Type(() => SignupAccountDto)
  account: SignupAccountDto;

  @ApiProperty({ type: () => CreateVolunteerDto })
  @ValidateNested()
  @Type(() => CreateVolunteerDto)
  registration: CreateVolunteerDto;
}

