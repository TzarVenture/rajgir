import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller';
import { ChatGateway } from './chat.gateway';
import { ChatReportsController } from './chat-reports.controller';
import { ChatReportsService } from './chat-reports.service';
import { ChatService } from './chat.service';
import { ChatTicketService } from './chat-ticket.service';

@Module({
  controllers: [ChatController, ChatReportsController],
  providers: [ChatService, ChatTicketService, ChatGateway, ChatReportsService],
  exports: [ChatService, ChatGateway],
})
export class ChatModule {}
