import { Module } from '@nestjs/common';
import { PaymentGateway } from './payment.gateway';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { RazorpayGateway } from './razorpay.gateway';

@Module({
  controllers: [PaymentsController],
  providers: [PaymentsService, { provide: PaymentGateway, useClass: RazorpayGateway }],
  exports: [PaymentsService],
})
export class PaymentsModule {}
