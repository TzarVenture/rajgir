import { IsOptional, IsString, MaxLength } from 'class-validator';

export class SearchRunnersDto {
  @IsString()
  @MaxLength(60)
  q: string;
}

export class ConnectionPageDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;
}
