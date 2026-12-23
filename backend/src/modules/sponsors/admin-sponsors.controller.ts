import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import {
  CancelSponsorPaymentDto,
  CreateSponsorDeliverableDto,
  ReleaseSponsorPaymentDto,
  SendSponsorTermsDto,
  StaffSponsorMessageDto,
  UpdateSponsorDeliverableDto,
  UpdateSponsorPaymentDto,
} from './dto/sponsors.dto';
import { SponsorDealsService, SponsorStaffActor } from './sponsor-deals.service';

const uuid = new ParseUUIDPipe();

function actorOf(auth: AuthContext): SponsorStaffActor {
  return { id: auth.dbUser.id, email: auth.dbUser.email ?? '', role: auth.dbUser.role ?? Role.SUPER_ADMIN };
}

/** Staff side of sponsor deals: messages, terms, payment requests and the deliverables checklist. */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('admin/sponsors')
export class AdminSponsorsController {
  constructor(private readonly deals: SponsorDealsService) {}

  @Get('deals')
  @ApiOperation({ summary: 'Every sponsor with the state of their deal' })
  list() {
    return this.deals.adminListDeals();
  }

  @Get('payments')
  @ApiOperation({ summary: 'All sponsor payment requests' })
  payments() {
    return this.deals.adminListPayments();
  }

  @Get(':id/deal')
  @ApiOperation({ summary: "One sponsor's full deal, including staff-only notes" })
  deal(@Param('id', uuid) id: string) {
    return this.deals.adminDeal(id);
  }

  @Post(':id/messages')
  @ApiOperation({ summary: 'Message the sponsor, or add a staff-only note' })
  message(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: StaffSponsorMessageDto) {
    return this.deals.staffPostMessage(id, dto, actorOf(auth));
  }

  @Post(':id/terms')
  @ApiOperation({ summary: 'Send a new terms version to the sponsor' })
  sendTerms(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: SendSponsorTermsDto) {
    return this.deals.sendTerms(id, dto, actorOf(auth));
  }

  @Post('terms/:termsId/withdraw')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Withdraw terms the sponsor has not answered yet' })
  withdrawTerms(@CurrentUser() auth: AuthContext, @Param('termsId', uuid) termsId: string) {
    return this.deals.withdrawTerms(termsId, actorOf(auth));
  }

  @Post(':id/payments')
  @ApiOperation({ summary: 'Release an amount for the sponsor to pay' })
  release(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: ReleaseSponsorPaymentDto) {
    return this.deals.releasePayment(id, dto, actorOf(auth));
  }

  @Patch('payments/:paymentId')
  @ApiOperation({ summary: 'Edit a payment request that is not paid yet' })
  updatePayment(@CurrentUser() auth: AuthContext, @Param('paymentId', uuid) paymentId: string, @Body() dto: UpdateSponsorPaymentDto) {
    return this.deals.updatePayment(paymentId, dto, actorOf(auth));
  }

  @Post('payments/:paymentId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a payment request that is not paid yet' })
  cancelPayment(@CurrentUser() auth: AuthContext, @Param('paymentId', uuid) paymentId: string, @Body() dto: CancelSponsorPaymentDto) {
    return this.deals.cancelPayment(paymentId, dto, actorOf(auth));
  }

  @Post(':id/deliverables')
  @ApiOperation({ summary: 'Add a checklist item' })
  createDeliverable(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: CreateSponsorDeliverableDto) {
    return this.deals.createDeliverable(id, dto, actorOf(auth));
  }

  @Patch('deliverables/:itemId')
  @ApiOperation({ summary: 'Edit a checklist item' })
  updateDeliverable(@CurrentUser() auth: AuthContext, @Param('itemId', uuid) itemId: string, @Body() dto: UpdateSponsorDeliverableDto) {
    return this.deals.updateDeliverable(itemId, dto, actorOf(auth));
  }

  @Delete('deliverables/:itemId')
  @ApiOperation({ summary: 'Remove a checklist item' })
  deleteDeliverable(@CurrentUser() auth: AuthContext, @Param('itemId', uuid) itemId: string) {
    return this.deals.deleteDeliverable(itemId, actorOf(auth));
  }
}
