import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsArray,
  IsEmail,
  IsIn,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PASSWORD_RULE } from '../../auth/dto/auth.dto';
import { BLOOD_GROUPS, RUNNER_GENDERS, TSHIRT_SIZES } from '../../../common/constants/event';

export class CreateRunnerDto {
  @ApiPropertyOptional({
    example: false,
    description:
      'True when the runner chooses their race later (from the runner portal). Only the personal details are saved: no race, price or place, and nothing to pay yet.',
  })
  @IsOptional()
  @IsBoolean()
  raceLater?: boolean;

  @ApiPropertyOptional({ example: '21.1 KM', description: 'Required unless raceLater is true; must be absent when it is.' })
  @ValidateIf((o: CreateRunnerDto) => !o.raceLater)
  @IsString()
  @IsNotEmpty({ message: 'Choose a race category, or choose to pick your race later.' })
  categoryDistance?: string;

  // Name, email and mobile are not accepted here: they come from the signed-in account (users table).

  @ApiProperty({ example: '1995-08-15' })
  @IsString()
  @IsNotEmpty()
  dateOfBirth: string;

  @ApiProperty({ example: 'Male' })
  @IsString()
  @IsIn(RUNNER_GENDERS, { message: 'Choose Male, Female or Other.' })
  @MaxLength(16)
  gender: string;

  @ApiProperty({ example: 'B+' })
  @IsString()
  @IsIn(BLOOD_GROUPS, { message: 'Choose a valid blood group.' })
  @MaxLength(8)
  bloodGroup: string;

  @ApiProperty({ example: 'L' })
  @IsString()
  @IsIn(TSHIRT_SIZES, { message: 'Choose a valid T-shirt size.' })
  @MaxLength(8)
  tshirtSize: string;

  @ApiPropertyOptional({ example: 'RAHUL K', description: "Name printed on the bib. Optional: the runner's first name is used when empty." })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  bibName?: string;

  @ApiProperty({ example: 'Ramesh Kumar' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  emergencyName: string;

  @ApiProperty({ example: 'Father' })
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

  @ApiProperty({ example: 'Patna' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  city: string;

  @ApiProperty({ example: 'Bihar' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  state: string;

  @ApiProperty({ example: '800001' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  pincode: string;

  @ApiPropertyOptional({ example: 'India', default: 'India' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  country?: string;

  @ApiPropertyOptional({ example: 'Patna Striders' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  runningClub?: string;

  @ApiPropertyOptional({ example: ['medal_engraving', 'breakfast'] })
  @IsOptional()
  @IsArray()
  selectedAddons?: string[];

  @ApiPropertyOptional({ example: 'EARLY2027' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  couponCode?: string;

  @ApiPropertyOptional({
    example: '01:55',
    description: 'Expected finish time HH:MM (timed categories only); used to seed start waves.',
  })
  @IsOptional()
  @Matches(/^\d{1,2}:[0-5]\d$/, { message: 'Expected finish time must look like HH:MM' })
  estimatedFinishTime?: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  waiverAgreed: boolean;
}

export class SignupAccountDto {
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

  @ApiProperty({ example: 'rahul@example.com' })
  @IsEmail({}, { message: 'Enter a valid email address.' })
  @MaxLength(128)
  email: string;

  @ApiProperty({ example: '9876543210' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  mobile: string;

  /** Required: every account must be able to sign in (no password-less placeholder accounts). */
  @ApiProperty({ example: 'secret123' })
  @IsString()
  @MinLength(8, { message: PASSWORD_RULE })
  @MaxLength(72, { message: PASSWORD_RULE })
  password: string;

  /** Code of the influencer link this person came through. A code that does not work (any more) is ignored. */
  @ApiPropertyOptional({ example: 'RAVI10' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  referralCode?: string;
}

export class RegisterRunnerWithAccountDto {
  @ApiProperty({ type: () => SignupAccountDto })
  @ValidateNested()
  @Type(() => SignupAccountDto)
  account: SignupAccountDto;

  @ApiProperty({ type: () => CreateRunnerDto })
  @ValidateNested()
  @Type(() => CreateRunnerDto)
  registration: CreateRunnerDto;
}

/**
 * A runner who chose "pick my race later" enters a race from their portal. Their personal details
 * were saved at registration; only the race choices are sent here (the API prices everything).
 */
export class ChooseRaceDto {
  @ApiProperty({ example: '21.1 KM' })
  @IsString()
  @IsNotEmpty()
  categoryDistance: string;

  @ApiPropertyOptional({ example: ['hoodie'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  selectedAddons?: string[];

  @ApiPropertyOptional({ example: 'EARLYBIRD' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  couponCode?: string;

  @ApiPropertyOptional({ example: '01:55', description: 'Expected finish time HH:MM (timed categories only).' })
  @IsOptional()
  @Matches(/^\d{1,2}:[0-5]\d$/, { message: 'Expected finish time must look like HH:MM' })
  estimatedFinishTime?: string;
}

export class CreateRunnerAppealDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  @IsUUID('4', { message: 'Select a valid race category.' })
  categoryId: string;

  @ApiProperty({ example: 'Missed the deadline due to travel; would like to participate.' })
  @IsString()
  @IsNotEmpty()
  @MinLength(5, { message: 'Please explain why you need a late entry (at least 5 characters).' })
  @MaxLength(500, { message: 'Keep your reason under 500 characters.' })
  reason: string;

  @ApiPropertyOptional({ example: 'rahul@example.com' })
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid email address.' })
  @MaxLength(160)
  email?: string;

  @ApiPropertyOptional({ example: 'Rahul Verma' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string;

  @ApiPropertyOptional({ example: '9876543210' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;
}
