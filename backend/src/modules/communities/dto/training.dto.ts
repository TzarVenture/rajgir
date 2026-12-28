import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** The optional attendance time frame of a session. */
class AttendanceWindowDto {
  @ApiPropertyOptional({ default: 30, description: 'Minutes before the start that attendance opens' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(120, { message: 'Attendance can open at most 2 hours before the start.' })
  opensBeforeMin?: number;

  @ApiPropertyOptional({ default: 0, description: 'Minutes before the end that attendance closes' })
  @IsOptional()
  @IsInt()
  @Min(0, { message: 'Attendance must close by the end of the session.' })
  @Max(1439)
  closesBeforeEndMin?: number;
}

export class TrainingSlotDto extends AttendanceWindowDto {
  @ApiProperty({ minimum: 0, maximum: 6, description: '0 = Sunday' })
  @IsInt()
  @Min(0)
  @Max(6)
  weekday: number;

  @ApiProperty({ example: '06:00' })
  @Matches(TIME, { message: 'Enter a start time.' })
  start: string;

  @ApiProperty({ example: '07:30' })
  @Matches(TIME, { message: 'Enter an end time.' })
  end: string;
}

export class TrainingScheduleDto {
  @ApiProperty({ type: [TrainingSlotDto] })
  @IsArray()
  @ArrayMaxSize(14, { message: 'At most 14 training slots a week.' })
  @ValidateNested({ each: true })
  @Type(() => TrainingSlotDto)
  slots: TrainingSlotDto[];
}

export class ExtraSessionDto extends AttendanceWindowDto {
  @ApiProperty({ example: '2027-01-15' })
  @Matches(DATE, { message: 'Choose a date.' })
  date: string;

  @ApiProperty({ example: '06:00' })
  @Matches(TIME, { message: 'Enter a start time.' })
  start: string;

  @ApiProperty({ example: '07:30' })
  @Matches(TIME, { message: 'Enter an end time.' })
  end: string;
}

export class CancelSessionDto {
  @ApiProperty()
  @IsBoolean()
  cancelled: boolean;
}

export class CheckInDto {
  @ApiProperty()
  @IsLatitude()
  latitude: number;

  @ApiProperty()
  @IsLongitude()
  longitude: number;

  @ApiProperty({ description: 'Metres, as the phone reports it' })
  @IsNumber()
  @Min(0)
  @Max(100_000)
  accuracy: number;
}

export class MarkAttendanceDto {
  @ApiProperty()
  @IsBoolean()
  present: boolean;

  @ApiProperty({ example: 'Phone battery was dead; I saw them there.' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(3, 200, { message: 'Give a reason (3 to 200 characters).' })
  reason: string;
}
