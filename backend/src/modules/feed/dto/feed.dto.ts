import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { MAX_COMMENT_LENGTH, MAX_IMAGES, MAX_POST_LENGTH, MAX_REPORT_DETAILS, REPORT_REASONS, type ReportReason } from '../feed.rules';

/** Browsers submit line breaks as CRLF; count them once, the way they are stored. */
const unixLines = () => Transform(({ value }) => (typeof value === 'string' ? value.replace(/\r\n?/g, '\n') : value));

export class FeedQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  @IsOptional()
  @IsIn(['saved', 'mine'])
  filter?: 'saved' | 'mine';

  @IsOptional()
  @IsUUID()
  authorId?: string;
}

export class CursorQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;
}

export class CreatePostDto {
  @IsOptional()
  @unixLines()
  @IsString()
  @MaxLength(MAX_POST_LENGTH)
  body?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_IMAGES)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  mediaIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  videoUrl?: string;
}

export class UpdatePostDto {
  @unixLines()
  @IsString()
  @MaxLength(MAX_POST_LENGTH)
  body: string;
}

/** Sent next to the file: the size in pixels, so the page can reserve the space before the photo loads. */
export class UploadFeedMediaDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20000)
  width?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20000)
  height?: number;
}

export class CreateCommentDto {
  @unixLines()
  @IsString()
  @MaxLength(MAX_COMMENT_LENGTH)
  body: string;

  @IsOptional()
  @IsUUID()
  parentId?: string;
}

export class ReportPostDto {
  @IsIn([...REPORT_REASONS], { message: 'Choose a reason.' })
  reason: ReportReason;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_REPORT_DETAILS)
  details?: string;
}
