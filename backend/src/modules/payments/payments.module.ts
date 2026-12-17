import { Module } from '@nestjs/common';
import { PaymentGateway } from './payment.gateway';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { RazorpayGateway } from './razorpay.gateway';
import { TourismPaymentsService } from './tourism-payments.service';

@Module({
  controllers: [PaymentsController],
  providers: [PaymentsService, TourismPaymentsService, { provide: PaymentGateway, useClass: RazorpayGateway }],
  exports: [PaymentsService],
})
export class PaymentsModule {}
