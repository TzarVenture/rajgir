import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { Response } from 'express';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { AdminActor } from './admin.service';
import { AdminVendorsService } from './admin-vendors.service';
import { VendorOpsService } from '../registrations/vendor-ops.service';
import { ReviewVendorProductsDto, StaffVendorMessageDto } from '../registrations/dto/vendor-ops.dto';
import {
  AllocateVendorStallDto,
  ExpoStallStatusDto,
  MarkRefundedDto,
  ReleaseExpoStallsDto,
  UnassignStallDto,
  UpdateExpoStallDto,
  VendorComplianceDto,
} from './dto/admin-vendors.dto';

const uuid = new ParseUUIDPipe();

function actorOf(auth: AuthContext): AdminActor {
  return { id: auth.dbUser.id, email: auth.dbUser.email, role: auth.dbUser.role ?? Role.SUPER_ADMIN };
}

/** Staff-only: vendor stall allocation, stall inventory, stall payments & refunds, vendor compliance. */
@ApiTags('Admin — Vendors & Expo Stalls')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('admin')
export class AdminVendorsController {
  constructor(
    private readonly vendors: AdminVendorsService,
    private readonly ops: VendorOpsService,
  ) {}

  @Get('vendors/:id')
  @ApiOperation({ summary: 'One vendor: profile, products, stall, payments and messages (marks their messages read)' })
  vendor(@Param('id', uuid) id: string) {
    return this.ops.adminVendor(id);
  }

  @Post('vendors/:id/products/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Approve a vendor's product list, ask for changes, or reject it (per item, with notes)" })
  reviewProducts(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: ReviewVendorProductsDto) {
    return this.ops.reviewProducts(id, body, actorOf(auth));
  }

  @Post('vendors/:id/messages')
  @ApiOperation({ summary: 'Write to a vendor, or leave a staff-only note' })
  message(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: StaffVendorMessageDto) {
    return this.ops.staffPostMessage(id, body, actorOf(auth));
  }

  @Patch('vendors/:id/stall')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Allocate a stall from the inventory (or a new stall number) to a vendor' })
  allocate(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: AllocateVendorStallDto) {
    return this.vendors.allocateVendorStall(id, body, actorOf(auth));
  }

  @Patch('vendors/:id/compliance')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Mark a vendor's FSSAI compliance verified (or needing attention)" })
  compliance(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: VendorComplianceDto) {
    return this.vendors.setCompliance(id, body, actorOf(auth));
  }

  @Get('vendors/:id/fssai-document')
  @ApiOperation({ summary: "Download a vendor's FSSAI certificate" })
  async fssaiDocument(@Param('id', uuid) id: string, @Res({ passthrough: true }) res: Response) {
    const file = await this.vendors.fssaiDocument(id);
    res.set({
      'Content-Type': file.contentType,
      'Content-Disposition': `inline; filename="${file.filename}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(file.body);
  }

  @Get('stalls')
  @ApiOperation({ summary: 'Stall inventory with owner and checkout state' })
  listStalls() {
    return this.vendors.listExpoStalls();
  }

  @Post('stalls/release')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Add stall numbers to the inventory for vendors to buy' })
  release(@CurrentUser() auth: AuthContext, @Body() body: ReleaseExpoStallsDto) {
    return this.vendors.releaseExpoStalls(body, actorOf(auth));
  }

  @Patch('stalls/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Edit a stall (number, zone, size, category, rate, power charge, move-in, notes)' })
  update(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: UpdateExpoStallDto) {
    return this.vendors.updateExpoStall(id, body, actorOf(auth));
  }

  @Patch('stalls/:id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Enable or disable a stall nobody owns' })
  setStatus(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: ExpoStallStatusDto) {
    return this.vendors.updateExpoStallStatus(id, body, actorOf(auth));
  }

  @Post('stalls/:id/unassign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Take a stall back from its vendor (optionally flag the payment for refund)' })
  unassign(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: UnassignStallDto) {
    return this.vendors.unassignStall(id, body, actorOf(auth));
  }

  @Delete('stalls/:id')
  @ApiOperation({ summary: 'Delete a stall nobody owns or is paying for' })
  remove(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string) {
    return this.vendors.deleteExpoStall(id, actorOf(auth));
  }

  @Get('stall-orders')
  @ApiOperation({ summary: 'Stall payments: paid, refund due and refunded' })
  listOrders() {
    return this.vendors.listStallOrders();
  }

  @Patch('stall-orders/:id/refund')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record a refund made in the Razorpay dashboard' })
  refund(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() body: MarkRefundedDto) {
    return this.vendors.markStallOrderRefunded(id, body, actorOf(auth));
  }
}
