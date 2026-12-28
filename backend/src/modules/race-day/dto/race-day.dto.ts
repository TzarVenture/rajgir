import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { MAX_ACCEPTED_ACCURACY_M } from '../race-day.rules';

export class ResolveMapsLinkDto {
  @ApiProperty({ example: 'https://maps.app.goo.gl/AbCdEf123' })
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  link!: string;
}

export class RunnerCheckInDto {
  @ApiProperty()
  @IsUUID()
  registrationId!: string;

  @ApiProperty({ example: 25.0322 })
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ example: 85.4201 })
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;

  @ApiPropertyOptional({ example: 25, description: 'Accuracy the phone reported, in metres.' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(MAX_ACCEPTED_ACCURACY_M * 100)
  accuracyM?: number;
}

export class MarkArrivalDto {
  @ApiProperty()
  @IsUUID()
  registrationId!: string;

  @ApiPropertyOptional({ example: 'Arrived without a phone; bib checked at the start.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class UpdateArrivalDto {
  @ApiProperty({ example: 'Bib checked at the start.' })
  @IsString()
  @MaxLength(300)
  note!: string;
}

export const ARRIVAL_FILTERS = ['all', 'arrived', 'missing'] as const;

export class ListArrivalsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ enum: ARRIVAL_FILTERS })
  @IsOptional()
  @IsIn(ARRIVAL_FILTERS)
  status?: (typeof ARRIVAL_FILTERS)[number];

  @ApiPropertyOptional({ description: 'Name, email, registration number or bib number.' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  page?: number;
}
