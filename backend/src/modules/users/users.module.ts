import { Global, Module } from '@nestjs/common';
import { AvatarController } from './avatar.controller';
import { AvatarService } from './avatar.service';
import { UsersService } from './users.service';

/** Global so the app-wide SupabaseAuthGuard (which needs UsersService) and every feature module can use it. */
@Global()
@Module({
  controllers: [AvatarController],
  providers: [UsersService, AvatarService],
  exports: [UsersService, AvatarService],
})
export class UsersModule {}
