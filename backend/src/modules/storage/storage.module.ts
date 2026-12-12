import { Global, Module } from '@nestjs/common';
import { StorageService } from './storage.service';

/** Cloudflare R2 file storage for the whole app (profile photos now; banners and documents later). */
@Global()
@Module({
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}
