import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { MAX_VENDOR_DOC_BYTES, VendorPortalService } from './vendor-portal.service';
import { VendorOpsService } from './vendor-ops.service';
import { SubmitVendorProductsDto, UpdateVendorProductDto, VendorMessageDto, VendorProductDto } from './dto/vendor-ops.dto';

const uuid = new ParseUUIDPipe();

/** Expo vendor portal: stall marketplace, product list, messages with the expo desk, stall payments & receipts, FSSAI certificate. */
@ApiTags('Vendor Portal')
@ApiBearerAuth()
@Roles(Role.VENDOR)
@Controller('partners/vendor')
export class VendorPortalController {
  constructor(
    private readonly vendors: VendorPortalService,
    private readonly ops: VendorOpsService,
  ) {}

  @Get('products')
  @ApiOperation({ summary: 'My product list, its review status and the stall I have reserved' })
  products(@CurrentUser() auth: AuthContext) {
    return this.ops.myProducts(auth.dbUser.id);
  }

  @Post('products')
  @ApiOperation({ summary: 'Add a product I will sell' })
  createProduct(@CurrentUser() auth: AuthContext, @Body() body: VendorProductDto) {
    return this.ops.createProduct(auth.dbUser.id, body);
  }

  @Post('products/submit')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Send my product list for review, optionally reserving a stall meanwhile' })
  submitProducts(@CurrentUser() auth: AuthContext, @Body() body: SubmitVendorProductsDto) {
    return this.ops.submitProducts(auth.dbUser.id, body);
  }

  @Patch('products/:id')
  @ApiOperation({ summary: 'Edit one of my products (it goes back for review)' })
  updateProduct(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: UpdateVendorProductDto) {
    return this.ops.updateProduct(auth.dbUser.id, id, body);
  }

  @Delete('products/:id')
  @ApiOperation({ summary: 'Remove one of my products' })
  deleteProduct(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.ops.deleteProduct(auth.dbUser.id, id);
  }

  @Get('messages')
  @ApiOperation({ summary: 'My conversation with the expo desk (marks it read)' })
  messages(@CurrentUser() auth: AuthContext) {
    return this.ops.myThread(auth.dbUser.id);
  }

  @Post('messages')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Write to the expo desk' })
  postMessage(@CurrentUser() auth: AuthContext, @Body() body: VendorMessageDto) {
    return this.ops.vendorPostMessage(auth.dbUser.id, body.body);
  }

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
