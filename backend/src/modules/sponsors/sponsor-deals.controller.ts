import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, Param, ParseEnumPipe, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import {
  RequestTermsChangesDto,
  RespondSponsorTermsDto,
  SPONSOR_ITEM_KINDS,
  SponsorItemAppealDto,
  SponsorItemKind,
  SponsorMessageDto,
  SponsorUpdateDeliverableDto,
} from './dto/sponsors.dto';
import { SponsorDealsService } from './sponsor-deals.service';

const uuid = new ParseUUIDPipe();
const kindPipe = new ParseEnumPipe(Object.fromEntries(SPONSOR_ITEM_KINDS.map((k) => [k, k])), {
  exceptionFactory: () => new BadRequestException('Unknown item type.'),
});

/** The sponsor's side of the deal: messages, terms, checklist, appeals and payment requests. */
@ApiTags('Sponsor deal')
@ApiBearerAuth()
@Roles(Role.SPONSOR)
@Controller('partners/sponsor')
export class SponsorDealsController {
  constructor(private readonly deals: SponsorDealsService) {}

  @Get('deal')
  @ApiOperation({ summary: 'My sponsorship deal: terms versions, messages, payments and checklist' })
  deal(@CurrentUser() auth: AuthContext) {
    return this.deals.sponsorDeal(auth.dbUser.id);
  }

  @Get('deal/checklist')
  @ApiOperation({ summary: 'My deliverables checklist' })
  checklist(@CurrentUser() auth: AuthContext) {
    return this.deals.sponsorChecklist(auth.dbUser.id);
  }

  @Post('deal/messages')
  @ApiOperation({ summary: 'Send a message to the organisers' })
  message(@CurrentUser() auth: AuthContext, @Body() dto: SponsorMessageDto) {
    return this.deals.sponsorPostMessage(auth.dbUser.id, dto);
  }

  @Post('deal/terms/:id/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept a terms version (only the newest open version)' })
  accept(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: RespondSponsorTermsDto) {
    return this.deals.acceptTerms(auth.dbUser.id, id, dto.note);
  }

  @Post('deal/terms/:id/request-changes')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ask the organisers to change a terms version' })
  requestChanges(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: RequestTermsChangesDto) {
    return this.deals.requestTermsChanges(auth.dbUser.id, id, dto.note);
  }

  @Patch('deal/deliverables/:id')
  @ApiOperation({ summary: 'Update a checklist item I am responsible for' })
  updateDeliverable(@CurrentUser() auth: AuthContext, @Param('id', uuid) id: string, @Body() dto: SponsorUpdateDeliverableDto) {
    return this.deals.sponsorUpdateDeliverable(auth.dbUser.id, id, dto);
  }

  @Get('payments')
  @ApiOperation({ summary: 'Payment requests released to me by the organisers' })
  payments(@CurrentUser() auth: AuthContext) {
    return this.deals.sponsorPayments(auth.dbUser.id);
  }

  @Post('items/:kind/:id/appeal')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Appeal a rejected offer/giveaway, or ask to change an approved one' })
  appeal(
    @CurrentUser() auth: AuthContext,
    @Param('kind', kindPipe) kind: SponsorItemKind,
    @Param('id', uuid) id: string,
    @Body() dto: SponsorItemAppealDto,
  ) {
    return this.deals.appealItem(auth.dbUser.id, kind, id, dto.reason);
  }
}
