import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';
import { REGISTER_FILTERS } from '../volunteers.rules';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Filters of the admin attendance register (and its export). */
export class AttendanceRegisterQueryDto {
  @ApiPropertyOptional({ example: '2027-11-21', description: 'First day (India time). Default: today.' })
  @IsOptional()
  @Matches(DAY, { message: 'from must be YYYY-MM-DD' })
  from?: string;

  @ApiPropertyOptional({ example: '2027-11-21', description: 'Last day (India time). Default: same as from.' })
  @IsOptional()
  @Matches(DAY, { message: 'to must be YYYY-MM-DD' })
  to?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  stationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  volunteerId?: string;

  @ApiPropertyOptional({ enum: REGISTER_FILTERS })
  @IsOptional()
  @IsIn(REGISTER_FILTERS)
  status?: (typeof REGISTER_FILTERS)[number];

  @ApiPropertyOptional({ description: 'Name, phone or email' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({ enum: ['records', 'volunteers'] })
  @IsOptional()
  @IsIn(['records', 'volunteers'])
  view?: 'records' | 'volunteers';

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

export class AttendanceMonthQueryDto {
  @ApiPropertyOptional({ example: '2027-11' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}$/, { message: 'month must be YYYY-MM' })
  month?: string;
}

/** A volunteer asks the desk to fix their attendance for a shift (or one check-in). */
export class AttendanceRequestDto {
  @ApiPropertyOptional({ description: 'The shift they missed checking in to' })
  @IsOptional()
  @IsUUID()
  shiftId?: string;

  @ApiPropertyOptional({ description: 'The check-in whose times are wrong or that was never checked out' })
  @IsOptional()
  @IsUUID()
  attendanceId?: string;

  @ApiProperty({ example: '2027-11-21T00:30:00.000Z' })
  @IsDateString()
  checkInAt: string;

  @ApiProperty({ example: '2027-11-21T06:00:00.000Z' })
  @IsDateString()
  checkOutAt: string;

  @ApiProperty({ example: 'My phone battery died, so I could not check out.' })
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason: string;
}

export class DecideAttendanceRequestDto {
  @ApiPropertyOptional({ description: 'Approve with these times instead of the requested ones' })
  @IsOptional()
  @IsDateString()
  checkInAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  checkOutAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

/** Staff record attendance with times (a volunteer who was there but has no check-in). */
export class RecordAttendanceDto {
  @ApiProperty()
  @IsUUID()
  volunteerId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  shiftId?: string;

  @ApiProperty()
  @IsDateString()
  checkInAt: string;

  @ApiPropertyOptional({ description: 'Leave out while they are still on site' })
  @IsOptional()
  @IsDateString()
  checkOutAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class VerifyBadgeDto {
  @ApiProperty({ example: 'RMV1.<volunteer id>.<signature>' })
  @IsString()
  @MinLength(10)
  @MaxLength(200)
  code: string;
}
