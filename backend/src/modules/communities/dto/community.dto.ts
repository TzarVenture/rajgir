import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateCommunityDto {
  @ApiProperty({ example: 'Rajgir Road Runners', maxLength: 80 })
  @Transform(trim)
  @IsString()
  @Length(3, 80, { message: 'Community name must be 3 to 80 characters.' })
  name: string;

  @ApiProperty({ example: 'Weekend long runs and race-day support for our club.', maxLength: 500 })
  @Transform(trim)
  @IsString()
  @Length(10, 500, { message: 'Describe the community in 10 to 500 characters.' })
  description: string;

  @ApiProperty({ example: 'Patna', maxLength: 64 })
  @Transform(trim)
  @IsString()
  @Length(2, 64, { message: 'Enter the city (2 to 64 characters).' })
  city: string;

  @ApiPropertyOptional({ example: 'Marathon training', maxLength: 64 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(64, { message: 'Focus can be at most 64 characters.' })
  focus?: string;
}

/** Owner edit: every field optional, same limits as create. An empty focus clears it. */
export class UpdateCommunityDto {
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(3, 80, { message: 'Community name must be 3 to 80 characters.' })
  name?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(10, 500, { message: 'Describe the community in 10 to 500 characters.' })
  description?: string;

  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 64, { message: 'Enter the city (2 to 64 characters).' })
  city?: string;

  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(64, { message: 'Focus can be at most 64 characters.' })
  focus?: string;
}

export class JoinRequestDto {
  @ApiPropertyOptional({ example: 'I run 10K every weekend in Patna.', maxLength: 200 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200, { message: 'The note can be at most 200 characters.' })
  note?: string;
}

export class CommunityQueryDto {
  @ApiPropertyOptional({ description: 'Search by community, club or city', maxLength: 60 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  q?: string;
}
