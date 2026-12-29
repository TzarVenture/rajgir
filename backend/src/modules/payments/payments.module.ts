import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { PaymentGateway } from './payment.gateway';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { RazorpayGateway } from './razorpay.gateway';
import { SponsorPaymentsService } from './sponsor-payments.service';
import { TourismPaymentsService } from './tourism-payments.service';

@Module({
  imports: [ChatModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, TourismPaymentsService, SponsorPaymentsService, { provide: PaymentGateway, useClass: RazorpayGateway }],
  exports: [PaymentsService],
})
export class PaymentsModule {}
