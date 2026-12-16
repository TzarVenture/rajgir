import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** What Razorpay Checkout hands back to the browser after a successful payment. */
export class VerifyPaymentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  razorpay_order_id!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  razorpay_payment_id!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  razorpay_signature!: string;
}

export class CreateVendorStallOrderDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  stallId!: string;
}
