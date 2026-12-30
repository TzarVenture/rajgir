import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BibStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** 4 to 6 digit numeric bib number (e.g. 1045, 21045, or 104829). */
export const BIB_CODE_REGEX = /^\d{4,6}$/;
export const BIB_CODE_MESSAGE = 'Bib number must be 4 to 6 digits (0–9).';

export class ListBibsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({ enum: BibStatus })
  @IsOptional()
  @IsEnum(BibStatus)
  status?: BibStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  raceCategoryId?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export class CreateBibDto {
  @ApiProperty({ example: '21045', description: '4 to 6 digit numeric bib number' })
  @IsString()
  @Matches(BIB_CODE_REGEX, { message: BIB_CODE_MESSAGE })
  bibNumber: string;

  @ApiPropertyOptional({ example: 'E20034120123456789ABCDEF' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  rfidTag?: string | null;

  @ApiPropertyOptional({ description: 'Link immediately to a runner registration number' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  registrationNumber?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  raceCategoryId?: string | null;

  @ApiPropertyOptional({ enum: BibStatus })
  @IsOptional()
  @IsEnum(BibStatus)
  status?: BibStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;
}

export class UpdateBibDto {
  @ApiPropertyOptional({ example: '21045' })
  @IsOptional()
  @IsString()
  @Matches(BIB_CODE_REGEX, { message: BIB_CODE_MESSAGE })
  bibNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  rfidTag?: string | null;

  @ApiPropertyOptional({ enum: BibStatus })
  @IsOptional()
  @IsEnum(BibStatus)
  status?: BibStatus;

  @ApiPropertyOptional({ description: 'Registration number to assign to (null to unassign)' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  registrationNumber?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;
}

export class BulkBibUploadItemDto {
  @ApiPropertyOptional({ example: 'RJG-2027-10K-1042' })
  @IsString()
  @MaxLength(32)
  registrationNumber: string;

  @ApiProperty({ example: '21045' })
  @IsString()
  @MaxLength(12)
  bibNumber: string;

  @ApiPropertyOptional({ example: 'E20034120123456789ABCDEF' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  rfidTag?: string | null;
}

export class BulkBibUploadDto {
  @ApiProperty({ type: [BulkBibUploadItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2000)
  @ValidateNested({ each: true })
  @Type(() => BulkBibUploadItemDto)
  items: BulkBibUploadItemDto[];
}
