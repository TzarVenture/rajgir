import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RegisterTourismDto {
  @ApiProperty({ example: 'Rajgir Heritage Resort & Spa' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  businessName: string;

  @ApiProperty({ example: 'Hotel / Resort' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  serviceType: string;

  @ApiProperty({ example: 'Near Hot Water Springs, Kund Market, Rajgir' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  location: string;

  @ApiProperty({ example: '1.2 KM', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  distanceFromStartLine?: string;

  @ApiProperty({ example: '45 Deluxe Rooms' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  inventoryCapacity: string;

  @ApiProperty({ example: '20% Flat Discount for Verified Bib Holders', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  discountOffering?: string;
}

