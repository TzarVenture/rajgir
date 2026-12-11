import { Controller, Delete, HttpCode, HttpStatus, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { AvatarService, MAX_AVATAR_BYTES } from './avatar.service';

/** The signed-in person's own profile photo. */
@ApiTags('Users')
@ApiBearerAuth()
@Controller('users/me/avatar')
export class AvatarController {
  constructor(private readonly avatars: AvatarService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_AVATAR_BYTES, files: 1, fields: 0 } }))
  @ApiOperation({ summary: 'Upload my profile photo (JPEG, PNG or WebP, up to 2 MB)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  upload(@CurrentUser() auth: AuthContext, @UploadedFile() file?: { buffer?: Buffer; size?: number }) {
    return this.avatars.set(auth.dbUser.id, file);
  }

  @Delete()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Remove my profile photo' })
  remove(@CurrentUser() auth: AuthContext) {
    return this.avatars.remove(auth.dbUser.id);
  }
}
