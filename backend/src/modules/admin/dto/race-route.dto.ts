import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsISO8601, IsNotEmpty, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { MAX_ROUTE_POINTS, ROUTE_POINT_TYPES } from '../race-route.util';

export class RoutePointDto {
  @ApiPropertyOptional({ description: 'Keep the id when editing an existing point.' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  id?: string;

  @ApiPropertyOptional({ enum: ROUTE_POINT_TYPES })
  @IsIn(ROUTE_POINT_TYPES as readonly string[], { message: 'Choose a point type from the list.' })
  type!: string;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsString()
  @IsNotEmpty({ message: 'Give every point a name.' })
  @MaxLength(80)
  name!: string;

  @Type(() => Number)
  @IsNumber({}, { message: 'Latitude must be a number.' })
  @Min(-90)
  @Max(90)
  lat!: number;

  @Type(() => Number)
  @IsNumber({}, { message: 'Longitude must be a number.' })
  @Min(-180)
  @Max(180)
  lng!: number;
}

/** Save a race's course: a new path (from a GPX file), its points, or both. */
export class SaveRaceRouteDto {
  @ApiPropertyOptional({ description: '[[lat, lng], ...] in running order. Omit to keep the current route and only change the points.' })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(2, { message: 'The route needs at least two points.' })
  @ArrayMaxSize(3000, { message: 'The route has too many points. Simplify it first.' })
  path?: unknown[];

  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  fileName?: string;

  @ApiPropertyOptional({ type: [RoutePointDto], description: 'The full list of points (replaces the current list). Omit to keep them.' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ROUTE_POINTS, { message: `A route can have at most ${MAX_ROUTE_POINTS} points.` })
  @ValidateNested({ each: true })
  @Type(() => RoutePointDto)
  points?: RoutePointDto[];

  @ApiPropertyOptional({ description: 'routeUpdatedAt the editor loaded (null when there was no route): refuses to overwrite a newer save.' })
  @IsOptional()
  @IsISO8601()
  version?: string | null;
}
