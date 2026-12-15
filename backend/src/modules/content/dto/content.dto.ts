import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { RESULT_STATUSES } from '../content.util';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Empty strings become undefined, so "clear this field" and "not sent" are told apart by null only. */
const trimOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);

export const CONTENT_STATUSES = ['DRAFT', 'PUBLISHED', 'HIDDEN'] as const;
export type ContentStatusValue = (typeof CONTENT_STATUSES)[number];
export const MEDIA_SECTIONS = ['EVENT', 'RACE_DAY', 'PRESS_KIT'] as const;
export type MediaSectionValue = (typeof MEDIA_SECTIONS)[number];
/** Albums and videos live on /media (EVENT) or /results (RACE_DAY); the press kit takes files only. */
export const GALLERY_SECTIONS = ['EVENT', 'RACE_DAY'] as const;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_MESSAGE = 'Use lowercase letters, numbers and hyphens only (for example "start-line-2027").';

export const MAX_IMPORT_ROWS = 10_000;
export const MAX_PRESS_BODY = 50_000;

// ---------------------------------------------------------------- Albums

export class CreateAlbumDto {
  @ApiProperty({ maxLength: 160 }) @Transform(trim) @IsString() @Length(3, 160) title: string;
  @ApiPropertyOptional({ maxLength: 1000 }) @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(1000) description?: string | null;
  @ApiProperty({ enum: GALLERY_SECTIONS }) @IsIn(GALLERY_SECTIONS, { message: 'Choose Media (event photos) or Results (race-day photos).' }) section: 'EVENT' | 'RACE_DAY';
  @ApiPropertyOptional() @IsOptional() @ValidateIf((_o, v) => v !== null) @IsUUID() raceCategoryId?: string | null;
  @ApiPropertyOptional({ example: '2027-11-21' }) @IsOptional() @ValidateIf((_o, v) => v !== null) @IsDateString() eventDate?: string | null;
}

export class UpdateAlbumDto {
  @ApiPropertyOptional({ maxLength: 160 }) @IsOptional() @Transform(trim) @IsString() @Length(3, 160) title?: string;
  @ApiPropertyOptional({ maxLength: 100 }) @IsOptional() @Transform(trim) @IsString() @Length(3, 100) @Matches(SLUG, { message: SLUG_MESSAGE }) slug?: string;
  @ApiPropertyOptional({ maxLength: 1000 }) @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(1000) description?: string | null;
  @ApiPropertyOptional({ enum: GALLERY_SECTIONS }) @IsOptional() @IsIn(GALLERY_SECTIONS) section?: 'EVENT' | 'RACE_DAY';
  @ApiPropertyOptional() @IsOptional() @ValidateIf((_o, v) => v !== null) @IsUUID() raceCategoryId?: string | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((_o, v) => v !== null) @IsDateString() eventDate?: string | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((_o, v) => v !== null) @IsUUID() coverItemId?: string | null;
}

export class ContentStatusDto {
  @ApiProperty({ enum: CONTENT_STATUSES }) @IsIn(CONTENT_STATUSES) status: ContentStatusValue;
  /** Press releases only: when it goes live (a future time schedules it). Defaults to now. */
  @ApiPropertyOptional() @IsOptional() @IsDateString() publishedAt?: string;
}

export class ReorderDto {
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(2000) @IsUUID('all', { each: true }) itemIds: string[];
}

export class BibTagRowDto {
  @ApiProperty({ maxLength: 200 }) @Transform(trim) @IsString() @Length(1, 200) file: string;
  @ApiProperty({ example: '101, 2045' }) @IsString() @MaxLength(600) bibs: string;
}

export class BibTagsDto {
  @ApiProperty({ type: [BibTagRowDto] }) @IsArray() @ArrayMaxSize(5000) @ValidateNested({ each: true }) @Type(() => BibTagRowDto) rows: BibTagRowDto[];
}

export class AlbumListQueryDto {
  @ApiPropertyOptional({ enum: GALLERY_SECTIONS }) @IsOptional() @IsIn(GALLERY_SECTIONS) section?: 'EVENT' | 'RACE_DAY';
}

// ---------------------------------------------------------------- Items (photos, videos, files)

export class UpdateItemDto {
  @ApiPropertyOptional({ maxLength: 160 }) @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(160) title?: string | null;
  @ApiPropertyOptional({ maxLength: 500 }) @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(500) caption?: string | null;
  @ApiPropertyOptional({ maxLength: 80 }) @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(80) creatorHandle?: string | null;
  @ApiPropertyOptional({ example: '101, 2045' }) @IsOptional() @IsString() @MaxLength(600) bibNumbers?: string;
  @ApiPropertyOptional({ enum: ['PUBLISHED', 'HIDDEN'] }) @IsOptional() @IsIn(['PUBLISHED', 'HIDDEN']) status?: 'PUBLISHED' | 'HIDDEN';
  @ApiPropertyOptional({ enum: GALLERY_SECTIONS }) @IsOptional() @IsIn(GALLERY_SECTIONS) section?: 'EVENT' | 'RACE_DAY';
}

export class CreateCommunityPostDto {
  @ApiProperty({ example: 'https://www.instagram.com/reel/ABC123/', maxLength: 1000 })
  @Transform(trim)
  @IsString()
  @Length(8, 1000)
  url: string;

  @ApiProperty({ enum: ['IMAGE', 'VIDEO'] })
  @IsIn(['IMAGE', 'VIDEO'])
  kind: 'IMAGE' | 'VIDEO';

  @ApiProperty({ maxLength: 160 })
  @Transform(trim)
  @IsString()
  @Length(2, 160)
  title: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500)
  caption?: string | null;

  @ApiPropertyOptional({ maxLength: 80, example: '@rajgir_runners' })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(80)
  creatorHandle?: string | null;

  @ApiPropertyOptional({ enum: ['PUBLISHED', 'HIDDEN'] })
  @IsOptional()
  @IsIn(['PUBLISHED', 'HIDDEN'])
  status?: 'PUBLISHED' | 'HIDDEN';
}

export class CreateVideoLinkDto {
  @ApiProperty({ example: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', maxLength: 1000 }) @Transform(trim) @IsString() @Length(8, 1000) url: string;
  @ApiProperty({ maxLength: 160 }) @Transform(trim) @IsString() @Length(2, 160) title: string;
  @ApiPropertyOptional({ maxLength: 500 }) @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(500) caption?: string | null;
  @ApiProperty({ enum: GALLERY_SECTIONS }) @IsIn(GALLERY_SECTIONS) section: 'EVENT' | 'RACE_DAY';
  @ApiPropertyOptional({ enum: ['PUBLISHED', 'HIDDEN'] }) @IsOptional() @IsIn(['PUBLISHED', 'HIDDEN']) status?: 'PUBLISHED' | 'HIDDEN';
}

/** Text fields sent with a multipart upload (every value arrives as a string). */
export class UploadMetaDto {
  @ApiPropertyOptional({ maxLength: 160 }) @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(160) title?: string | null;
  @ApiPropertyOptional({ maxLength: 500 }) @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(500) caption?: string | null;
  @ApiPropertyOptional({ enum: MEDIA_SECTIONS }) @IsOptional() @IsIn(GALLERY_SECTIONS) section?: 'EVENT' | 'RACE_DAY';
  @ApiPropertyOptional({ enum: ['PUBLISHED', 'HIDDEN'] }) @IsOptional() @IsIn(['PUBLISHED', 'HIDDEN']) status?: 'PUBLISHED' | 'HIDDEN';
}

export class ItemListQueryDto {
  @ApiPropertyOptional({ enum: GALLERY_SECTIONS }) @IsOptional() @IsIn(GALLERY_SECTIONS) section?: 'EVENT' | 'RACE_DAY';
}

// ---------------------------------------------------------------- Press releases

export class CreatePressReleaseDto {
  @ApiProperty({ maxLength: 200 }) @Transform(trim) @IsString() @Length(5, 200) title: string;
  @ApiProperty({ maxLength: 500 }) @Transform(trim) @IsString() @Length(10, 500) summary: string;
  @ApiProperty({ maxLength: MAX_PRESS_BODY }) @IsString() @Length(1, MAX_PRESS_BODY) body: string;
  @ApiPropertyOptional({ maxLength: 140 }) @IsOptional() @Transform(trim) @IsString() @Length(3, 140) @Matches(SLUG, { message: SLUG_MESSAGE }) slug?: string;
}

export class UpdatePressReleaseDto {
  @ApiPropertyOptional({ maxLength: 200 }) @IsOptional() @Transform(trim) @IsString() @Length(5, 200) title?: string;
  @ApiPropertyOptional({ maxLength: 500 }) @IsOptional() @Transform(trim) @IsString() @Length(10, 500) summary?: string;
  @ApiPropertyOptional({ maxLength: MAX_PRESS_BODY }) @IsOptional() @IsString() @Length(1, MAX_PRESS_BODY) body?: string;
  @ApiPropertyOptional({ maxLength: 140 }) @IsOptional() @Transform(trim) @IsString() @Length(3, 140) @Matches(SLUG, { message: SLUG_MESSAGE }) slug?: string;
}

// ---------------------------------------------------------------- Results

export class ResultImportRowDto {
  /** Bib number or registration number: one of them identifies the runner. */
  @ApiPropertyOptional({ maxLength: 12 }) @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(12) bib?: string | null;
  @ApiPropertyOptional({ maxLength: 32 }) @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(32) registrationNumber?: string | null;
  @ApiProperty({ enum: RESULT_STATUSES }) @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value)) @IsString() @MaxLength(12) status: string;
  @ApiPropertyOptional({ example: '1:42:10' }) @IsOptional() @IsString() @MaxLength(16) gunTime?: string;
  @ApiPropertyOptional({ example: '1:41:55' }) @IsOptional() @IsString() @MaxLength(16) netTime?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(8) overallRank?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(8) genderRank?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(8) categoryRank?: string;
  @ApiPropertyOptional({ maxLength: 24 }) @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(24) ageCategory?: string | null;
}

export class ResultImportDto {
  @ApiProperty({ type: [ResultImportRowDto] })
  @IsArray()
  @ArrayMaxSize(MAX_IMPORT_ROWS, { message: `Import at most ${MAX_IMPORT_ROWS} rows at a time.` })
  @ValidateNested({ each: true })
  @Type(() => ResultImportRowDto)
  rows: ResultImportRowDto[];

  /** Check only: report what would change and every problem, save nothing. */
  @ApiPropertyOptional() @IsOptional() @IsBoolean() dryRun?: boolean;

  /** Work out overall, gender and age-group ranks from the times after importing (recommended). */
  @ApiPropertyOptional() @IsOptional() @IsBoolean() calculateRanks?: boolean;
}

export class ResultListQueryDto {
  @ApiPropertyOptional({ maxLength: 60 }) @IsOptional() @Transform(trim) @IsString() @MaxLength(60) q?: string;
  @ApiPropertyOptional({ enum: RESULT_STATUSES }) @IsOptional() @IsIn(RESULT_STATUSES) status?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) page?: number;
}

export class ResultEntryDto {
  @ApiProperty({ enum: RESULT_STATUSES }) @IsIn(RESULT_STATUSES) status: string;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((_o, v) => v !== null) @IsInt() @Min(0) @Max(86_399) gunTimeSeconds?: number | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((_o, v) => v !== null) @IsInt() @Min(0) @Max(86_399) netTimeSeconds?: number | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((_o, v) => v !== null) @IsInt() @Min(1) overallRank?: number | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((_o, v) => v !== null) @IsInt() @Min(1) genderRank?: number | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((_o, v) => v !== null) @IsInt() @Min(1) categoryRank?: number | null;
  @ApiPropertyOptional({ maxLength: 24 }) @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(24) ageCategory?: string | null;
}

export class ResultReleaseDto {
  @ApiProperty({ enum: ['publish', 'unpublish'] }) @IsIn(['publish', 'unpublish']) action: 'publish' | 'unpublish';
  @ApiPropertyOptional({ maxLength: 300 }) @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(300) note?: string | null;
  /** Tell runners in this race that their result is out (first publish only). */
  @ApiPropertyOptional() @IsOptional() @IsBoolean() notifyRunners?: boolean;
}

// ---------------------------------------------------------------- Public queries

export class PublicPageQueryDto {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) page?: number;
}

export class PublicSectionQueryDto extends PublicPageQueryDto {
  @ApiPropertyOptional({ enum: GALLERY_SECTIONS }) @IsOptional() @IsIn(GALLERY_SECTIONS) section?: 'EVENT' | 'RACE_DAY';
}

export class PublicLeaderboardQueryDto extends PublicPageQueryDto {
  @ApiPropertyOptional({ enum: ['M', 'F'] }) @IsOptional() @IsIn(['M', 'F']) gender?: 'M' | 'F';
  @ApiPropertyOptional({ maxLength: 24 }) @IsOptional() @Transform(trim) @IsString() @MaxLength(24) ageCategory?: string;
  @ApiPropertyOptional({ maxLength: 60 }) @IsOptional() @Transform(trim) @IsString() @MaxLength(60) q?: string;
}

export class PublicSearchQueryDto {
  @ApiProperty({ maxLength: 60 }) @Transform(trim) @IsString() @Length(2, 60) q: string;
}
