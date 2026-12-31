import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { PaymentGateway } from './payment.gateway';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { GroupPaymentsService } from './group-payments.service';
import { RazorpayGateway } from './razorpay.gateway';
import { SponsorPaymentsService } from './sponsor-payments.service';
import { TourismPaymentsService } from './tourism-payments.service';

@Module({
  imports: [ChatModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, GroupPaymentsService, TourismPaymentsService, SponsorPaymentsService, { provide: PaymentGateway, useClass: RazorpayGateway }],
  exports: [PaymentsService, GroupPaymentsService],
})
export class PaymentsModule {}
