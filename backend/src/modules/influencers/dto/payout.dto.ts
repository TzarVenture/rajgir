import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { MAX_PAYMENT, PAYMENT_METHODS, type PaymentMethod } from '../payouts.rules';

/** Fields left out keep their saved value; an empty text clears it. Formats are checked together in payouts.rules. */
export class SavePayoutDetailsDto {
  @ApiPropertyOptional({ example: 'Ravi Kumar' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  accountHolder?: string;

  @ApiPropertyOptional({ example: 'ravi@okbank' })
  @IsOptional()
  @IsString()
  @MaxLength(130)
  upiId?: string;

  @ApiPropertyOptional({ example: '123456789012' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  accountNumber?: string;

  @ApiPropertyOptional({ example: 'SBIN0001234' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  ifsc?: string;

  @ApiPropertyOptional({ example: 'State Bank of India' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  bankName?: string;

  @ApiPropertyOptional({ example: 'ABCDE1234F' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  pan?: string;
}

export class RecordPaymentDto {
  @ApiProperty({ example: 5000, description: 'Rupees' })
  @IsInt({ message: 'Enter the amount in whole rupees.' })
  @Min(1, { message: 'Enter an amount above zero.' })
  @Max(MAX_PAYMENT, { message: 'This amount is too large.' })
  amount: number;

  @ApiProperty({ example: '2027-01-15' })
  @IsString()
  @MaxLength(10)
  paidOn: string;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS)
  method: PaymentMethod;

  @ApiProperty({ example: '401234567890', description: 'UTR or UPI transaction ID' })
  @IsString()
  @IsNotEmpty({ message: 'Enter the transaction reference.' })
  @MaxLength(64)
  reference: string;

  @ApiPropertyOptional({ description: 'Shown to the influencer' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

/** Corrects a typing mistake; every change is written to the audit log. */
export class UpdatePaymentDto extends PartialType(RecordPaymentDto) {}

export class CancelPaymentDto {
  @ApiProperty({ description: 'Shown to the influencer' })
  @IsString()
  @IsNotEmpty({ message: 'Give a reason. The influencer will see it.' })
  @MaxLength(300)
  reason: string;
}
