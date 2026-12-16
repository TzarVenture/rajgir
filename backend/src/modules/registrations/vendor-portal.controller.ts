import { Controller, Delete, Get, HttpCode, HttpStatus, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { MAX_VENDOR_DOC_BYTES, VendorPortalService } from './vendor-portal.service';

/** Expo vendor portal: stall marketplace, stall payments & receipts, FSSAI certificate. */
@ApiTags('Vendor Portal')
@ApiBearerAuth()
@Roles(Role.VENDOR)
@Controller('partners/vendor')
export class VendorPortalController {
  constructor(private readonly vendors: VendorPortalService) {}

  @Get('stalls')
  @ApiOperation({ summary: 'Released stalls I can buy, and my allocated stall' })
  listStalls(@CurrentUser() auth: AuthContext) {
    return this.vendors.listStalls(auth.dbUser.id);
  }

  @Get('orders')
  @ApiOperation({ summary: 'My stall payments, receipts and refunds' })
  listOrders(@CurrentUser() auth: AuthContext) {
    return this.vendors.listOrders(auth.dbUser.id);
  }

  @Post('fssai-document')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_VENDOR_DOC_BYTES, files: 1, fields: 0 } }))
  @ApiOperation({ summary: 'Upload my FSSAI certificate (PDF, JPEG or PNG, up to 5 MB)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  uploadFssai(@CurrentUser() auth: AuthContext, @UploadedFile() file?: { buffer?: Buffer }) {
    return this.vendors.uploadFssaiDocument(auth.dbUser.id, file);
  }

  @Delete('fssai-document')
  @ApiOperation({ summary: 'Remove my FSSAI certificate' })
  removeFssai(@CurrentUser() auth: AuthContext) {
    return this.vendors.removeFssaiDocument(auth.dbUser.id);
  }
}
