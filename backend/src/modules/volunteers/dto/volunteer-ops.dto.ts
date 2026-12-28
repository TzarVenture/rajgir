import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DEFAULT_CHECKIN_RADIUS_M, MESSAGE_TOPICS, TASK_PRIORITIES, TASK_STATUSES, VOLUNTEER_ROLES, VOLUNTEER_STATUSES } from '../volunteers.rules';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DUTY_STATUSES, INCIDENT_SEVERITIES, INCIDENT_STATUSES, INCIDENT_TYPES } from '../../../common/constants/event';

/** Optional device location attached to check-ins and incidents. */
export class GeoDto {
  @ApiPropertyOptional({ example: 25.0257 })
  @IsOptional()
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional({ example: 85.4211 })
  @IsOptional()
  @IsLongitude()
  longitude?: number;

  @ApiPropertyOptional({ example: 15, description: 'Reported GPS accuracy in metres' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(50000)
  accuracyM?: number;
}

export class DutyStatusDto {
  @ApiProperty({ example: 'ON_BREAK', enum: DUTY_STATUSES })
  @IsIn(DUTY_STATUSES)
  status: string;
}

export class ChecklistItemDto {
  @ApiProperty({ example: 'hyd-cups-staged' })
  @Matches(/^[a-z0-9-]{1,48}$/, { message: 'Invalid checklist item' })
  itemId: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  done: boolean;
}

export class CreateIncidentDto extends GeoDto {
  @ApiProperty({ example: 'MEDICAL', enum: INCIDENT_TYPES })
  @IsIn(INCIDENT_TYPES)
  type: string;

  @ApiProperty({ example: 'HIGH', enum: INCIDENT_SEVERITIES })
  @IsIn(INCIDENT_SEVERITIES)
  severity: string;

  @ApiPropertyOptional({ example: false, description: 'SOS alerts are always stored as CRITICAL' })
  @IsOptional()
  @IsBoolean()
  isSos?: boolean;

  @ApiPropertyOptional({ example: 'Hydration point 4 (KM 10)' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  location?: string;

  @ApiPropertyOptional({ example: '21045' })
  @IsOptional()
  @Matches(/^[A-Z0-9-]{1,16}$/i, { message: 'Bib number may contain letters, digits and dashes' })
  runnerBib?: string;

  @ApiProperty({ example: 'Runner collapsed near the table, conscious, breathing. Medics requested.' })
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  description: string;
}

/** Staff: approve a volunteer and/or set their deployment. */
export class AssignVolunteerDto {
  @ApiPropertyOptional({ example: 'Water Stations' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  assignedRole?: string;

  @ApiPropertyOptional({ example: 'Hydration point 4 (KM 10)' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  assignedStation?: string;

  @ApiPropertyOptional({ example: 'Sector C' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  assignedSector?: string;

  @ApiPropertyOptional({ example: 'Priya Singh' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  supervisorName?: string;

  /** 10 digits, or "" to clear it (assignment fields are cleared with an empty string). */
  @ApiPropertyOptional({ example: '9876500000' })
  @IsOptional()
  @Matches(/^(\d{10})?$/, { message: 'Supervisor mobile must be 10 digits' })
  supervisorPhone?: string;

  @ApiPropertyOptional({ example: '2027-11-21T04:00:00+05:30' })
  @IsOptional()
  @IsDateString()
  shiftStart?: string;

  @ApiPropertyOptional({ example: '2027-11-21T11:00:00+05:30' })
  @IsOptional()
  @IsDateString()
  shiftEnd?: string;
}

export class UpdateIncidentDto {
  @ApiProperty({ example: 'ACKNOWLEDGED', enum: INCIDENT_STATUSES })
  @IsIn(INCIDENT_STATUSES)
  status: string;

  /** updatedAt the page showed; a decision on an incident changed since is refused. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  version?: string;

  @ApiPropertyOptional({ example: 'Medical team 2 attended; runner transferred to finish-line medical tent.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  resolutionNote?: string;
}

/** A rejected volunteer asks the organisers to look at their application again. */
export class ReappealVolunteerDto {
  @ApiProperty({ description: 'Why the application should be reconsidered', minLength: 10, maxLength: 500 })
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason: string;
}

/** Staff rejection of a volunteer application, with an optional reason the volunteer sees. */
export class RejectVolunteerDto {
  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

const VERSION = () => (target: object, key: string) => {
  ApiPropertyOptional({ description: 'updatedAt the page showed; refused with 409 if the row changed since' })(target, key);
  IsOptional()(target, key);
  IsDateString()(target, key);
};

// ---------------------------------------------------------------------------------------------
// Volunteer: own application, shifts, messages
// ---------------------------------------------------------------------------------------------

/** What a volunteer may change on their own application. The preferred role can change only while it is pending. */
export class UpdateMyVolunteerDto {
  @ApiPropertyOptional({ example: 'L' })
  @IsOptional()
  @IsIn(['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'])
  tShirtSize?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  emergencyContactName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^\d{10}$/, { message: 'Emergency contact must be a 10-digit mobile number' })
  emergencyContactPhone?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  availability?: string[];

  @ApiPropertyOptional({ enum: VOLUNTEER_ROLES })
  @IsOptional()
  @IsIn(VOLUNTEER_ROLES)
  rolePreference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  languagesSpoken?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  dietaryRestrictions?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  medicalCertification?: boolean;
}

export class WithdrawVolunteerDto {
  @ApiProperty({ minLength: 3, maxLength: 300 })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;
}

export class DeclineShiftDto {
  @ApiProperty({ minLength: 3, maxLength: 300 })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;
}

export class VolunteerMessageDto {
  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body: string;

  @ApiPropertyOptional({ enum: MESSAGE_TOPICS })
  @IsOptional()
  @IsIn(['GENERAL', 'SHIFT', 'INCIDENT', 'APPLICATION', 'ATTENDANCE'])
  topic?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  refId?: string;
}

// ---------------------------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------------------------

export class StaffVolunteerMessageDto extends VolunteerMessageDto {
  /** A staff-only note: the volunteer never sees it and nobody is notified. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  internal?: boolean;
}

export class VolunteerDecisionDto {
  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;

  @VERSION()
  version?: string;
}

/** Staff correction of a volunteer's details (the admin owns every record). */
export class StaffUpdateVolunteerDto extends UpdateMyVolunteerDto {
  @VERSION()
  version?: string;
}

export class StationDto {
  @ApiProperty({ example: 'Water Point KM 10' })
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  name: string;

  @ApiProperty({ enum: VOLUNTEER_ROLES })
  @IsIn(VOLUNTEER_ROLES)
  role: string;

  @ApiPropertyOptional({ example: 'C' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  sector?: string;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  kmMark?: number | null;

  @ApiPropertyOptional({ description: 'Optional race category id (null = all races / general duty)' })
  @IsOptional()
  @IsUUID()
  raceCategoryId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  mapsLink?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsLatitude()
  latitude?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsLongitude()
  longitude?: number | null;

  @ApiPropertyOptional({ example: 200, description: 'Geofence check-in radius in metres' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(25)
  @Max(5000)
  checkInRadiusM?: number;

  @ApiPropertyOptional({ description: 'Default reusable supervisor id for this station' })
  @IsOptional()
  @IsUUID()
  defaultSupervisorId?: string | null;

  @ApiProperty({ example: 12 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  capacity: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateStationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  name?: string;

  @ApiPropertyOptional({ enum: VOLUNTEER_ROLES })
  @IsOptional()
  @IsIn(VOLUNTEER_ROLES)
  role?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  sector?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  kmMark?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  raceCategoryId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  mapsLink?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsLatitude()
  latitude?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsLongitude()
  longitude?: number | null;

  @ApiPropertyOptional({ example: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(25)
  @Max(5000)
  checkInRadiusM?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  defaultSupervisorId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  capacity?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @VERSION()
  version?: string;
}

class ShiftFields {
  @ApiPropertyOptional({ description: 'Race category id; leave out for a shift that serves every race' })
  @IsOptional()
  @IsUUID()
  raceCategoryId?: string | null;

  @ApiPropertyOptional({ enum: VOLUNTEER_ROLES, description: "Defaults to the station's role" })
  @IsOptional()
  @IsIn(VOLUNTEER_ROLES)
  role?: string;

  @ApiPropertyOptional({ description: 'Reusable supervisor id; auto-fills supervisor name & mobile' })
  @IsOptional()
  @IsUUID()
  supervisorId?: string | null;

  @ApiPropertyOptional({ description: 'Reusable shift template id' })
  @IsOptional()
  @IsUUID()
  shiftTemplateId?: string | null;

  @ApiPropertyOptional({ maxLength: 128 })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  supervisorName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^(\d{10})?$/, { message: 'Supervisor mobile must be 10 digits' })
  supervisorPhone?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  instructions?: string;

  /** Place the volunteer even when the station is already full for that time. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowOverCapacity?: boolean;
}

export class CreateShiftDto extends ShiftFields {
  @ApiProperty()
  @IsUUID()
  stationId: string;

  @ApiProperty({ example: '2027-11-21T04:00:00+05:30' })
  @IsDateString()
  startsAt: string;

  @ApiProperty({ example: '2027-11-21T11:00:00+05:30' })
  @IsDateString()
  endsAt: string;
}

export class BulkShiftDto extends CreateShiftDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  volunteerIds: string[];
}

export class UpdateShiftDto extends ShiftFields {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  stationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endsAt?: string;

  @VERSION()
  version?: string;
}

export class CancelShiftDto {
  @ApiProperty({ minLength: 3, maxLength: 300 })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;

  @VERSION()
  version?: string;
}

export class StaffCheckInDto {
  @ApiPropertyOptional({ description: 'The shift to check in to; defaults to the shift happening now' })
  @IsOptional()
  @IsUUID()
  shiftId?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class StaffAttendanceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  checkInAt?: string;

  /** "" re-opens the check-in (the volunteer is on site again). */
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^$|^\d{4}-\d{2}-\d{2}T/, { message: 'checkOutAt must be a date-time' })
  checkOutAt?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;

  @VERSION()
  version?: string;
}

export class AnnounceDto {
  @ApiProperty({ maxLength: 120 })
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title: string;

  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  body: string;

  @ApiPropertyOptional({ description: 'Only volunteers with a live shift at this station' })
  @IsOptional()
  @IsUUID()
  stationId?: string;

  @ApiPropertyOptional({ description: 'Only volunteers with a live shift for this race' })
  @IsOptional()
  @IsUUID()
  raceCategoryId?: string;

  @ApiPropertyOptional({ enum: VOLUNTEER_ROLES, description: 'Only volunteers with a live shift in this role' })
  @IsOptional()
  @IsIn(VOLUNTEER_ROLES)
  role?: string;
}

export class VolunteerListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({ enum: VOLUNTEER_STATUSES })
  @IsOptional()
  @IsIn(VOLUNTEER_STATUSES)
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  stationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  raceCategoryId?: string;

  /** unassigned = approved with no live shift; unconfirmed = has a shift still waiting for an answer. */
  @ApiPropertyOptional({ enum: ['unassigned', 'unconfirmed', 'on_duty', 'unread'] })
  @IsOptional()
  @IsIn(['unassigned', 'unconfirmed', 'on_duty', 'unread'])
  view?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

// ---------------------------------------------------------------------------------------------
// Reusable Supervisors, Shift Templates & Assignable Tasks
// ---------------------------------------------------------------------------------------------

export class SupervisorDto {
  @ApiProperty({ example: 'Amit Kumar' })
  @IsString()
  @MinLength(2)
  @MaxLength(128)
  name: string;

  @ApiProperty({ example: '9876543210' })
  @Matches(/^\d{10}$/, { message: 'Mobile number must be 10 digits' })
  phone: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  email?: string;

  @ApiPropertyOptional({ example: 'A' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  sector?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateSupervisorDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(128)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^\d{10}$/, { message: 'Mobile number must be 10 digits' })
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  email?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  sector?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ShiftTemplateDto {
  @ApiProperty({ example: 'Morning Wave' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @ApiPropertyOptional({ example: '2027-11-21' })
  @IsOptional()
  @Matches(/^(\d{4}-\d{2}-\d{2})?$/, { message: 'Date must be YYYY-MM-DD' })
  shiftDate?: string | null;

  @ApiProperty({ example: '04:30' })
  @Matches(/^\d{2}:\d{2}$/, { message: 'Start time must be HH:mm' })
  startTime: string;

  @ApiProperty({ example: '10:30' })
  @Matches(/^\d{2}:\d{2}$/, { message: 'End time must be HH:mm' })
  endTime: string;

  @ApiPropertyOptional({ enum: VOLUNTEER_ROLES })
  @IsOptional()
  @IsIn(VOLUNTEER_ROLES)
  defaultRole?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateShiftTemplateDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^(\d{4}-\d{2}-\d{2})?$/, { message: 'Date must be YYYY-MM-DD' })
  shiftDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^\d{2}:\d{2}$/, { message: 'Start time must be HH:mm' })
  startTime?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^\d{2}:\d{2}$/, { message: 'End time must be HH:mm' })
  endTime?: string;

  @ApiPropertyOptional({ enum: VOLUNTEER_ROLES })
  @IsOptional()
  @IsIn(VOLUNTEER_ROLES)
  defaultRole?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class VolunteerTaskDto {
  @ApiProperty({ example: 'Set up water tables and cups' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ enum: TASK_PRIORITIES, default: 'MEDIUM' })
  @IsOptional()
  @IsIn(TASK_PRIORITIES)
  priority?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dueAt?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  volunteerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  stationId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  shiftId?: string | null;
}

export class UpdateVolunteerTaskDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ enum: TASK_PRIORITIES })
  @IsOptional()
  @IsIn(TASK_PRIORITIES)
  priority?: string;

  @ApiPropertyOptional({ enum: TASK_STATUSES })
  @IsOptional()
  @IsIn(TASK_STATUSES)
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dueAt?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  volunteerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  stationId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  shiftId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  completionNote?: string | null;
}

export class VolunteerTaskStatusDto {
  @ApiProperty()
  @IsBoolean()
  done: boolean;

  @ApiPropertyOptional({ description: 'Staff only: mark it for this one volunteer instead of the whole task' })
  @IsOptional()
  @IsUUID()
  volunteerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export { DEFAULT_CHECKIN_RADIUS_M };
