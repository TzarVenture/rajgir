import {
  IsString,
  IsNotEmpty,
  IsOptional,
  ValidateNested,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SignupAccountDto } from '../../runners/dto/create-runner.dto';

export class CreateInfluencerDto {
  // Name, email and mobile are not accepted here: they come from the signed-in account (users table).

  @ApiPropertyOptional({ example: 'The Patna Runner' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  stageName?: string;

  @ApiPropertyOptional({ example: 'Patna' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  city?: string;

  @ApiPropertyOptional({ example: 'India', default: 'India' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  country?: string;

  @ApiProperty({ example: 'Instagram' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  primaryPlatform: string;

  @ApiProperty({ example: 'https://instagram.com/thepatnarunner' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  profileUrl: string;

  @ApiProperty({ example: '45K' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  followerCount: string;

  @ApiPropertyOptional({ example: '4.8%' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  engagementRate?: string;

  @ApiProperty({ example: 'Fitness & Running' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  targetNiche: string;

  @ApiProperty({ example: '3 Reels, 5 Stories, Race Day Vlog' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  collaborationDeliverables: string;
}

export class RegisterInfluencerWithAccountDto {
  @ApiProperty({ type: () => SignupAccountDto })
  @ValidateNested()
  @Type(() => SignupAccountDto)
  account: SignupAccountDto;

  @ApiProperty({ type: () => CreateInfluencerDto })
  @ValidateNested()
  @Type(() => CreateInfluencerDto)
  registration: CreateInfluencerDto;
}

