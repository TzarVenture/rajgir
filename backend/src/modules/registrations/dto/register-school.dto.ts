import { IsNotEmpty, IsString, IsNumber, Min, Max, IsBoolean, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RegisterSchoolDto {
  @ApiProperty({ example: "St. Xavier's High School Rajgir" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  schoolName: string;

  @ApiProperty({ example: 'CBSE' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  boardAffiliation: string;

  @ApiProperty({ example: 'Rajgir' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  city: string;

  @ApiProperty({ example: 'Sister Mary Joseph' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  teacherInCharge: string;

  @ApiProperty({ example: 'Sports Director / Principal' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  teacherDesignation: string;

  @ApiProperty({ example: 50, maximum: 50 })
  @IsNumber()
  @Min(5)
  @Max(50, { message: 'Initial contingent is capped at 50 students. Submit an appeal to Admin from your dashboard for 50+.' })
  estimatedStudents: number;

  @ApiProperty({ example: true })
  @IsBoolean()
  parentalConsentAgreed: boolean;
}

