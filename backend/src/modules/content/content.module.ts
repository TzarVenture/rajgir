import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { StorageModule } from '../storage/storage.module';
import { ContentAdminController } from './content-admin.controller';
import { MediaService } from './media.service';
import { PressService } from './press.service';
import { PublicContentController } from './public-content.controller';
import { PublicContentService } from './public-content.service';
import { ResultsService } from './results.service';

/** Results and media publishing: staff manage it in the admin console, the website reads what is published. */
@Module({
  imports: [StorageModule, NotificationsModule],
  controllers: [ContentAdminController, PublicContentController],
  providers: [MediaService, PressService, ResultsService, PublicContentService],
})
export class ContentModule {}
