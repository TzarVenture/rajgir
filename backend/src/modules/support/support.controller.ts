import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { CreateMyTicketDto } from './dto/support.dto';
import { SupportService } from './support.service';

/** Support tickets for signed-in participants (runners, volunteers, influencers...). Staff manage them under /admin/support. */
@ApiTags('Support')
@ApiBearerAuth()
@Controller('support')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Post('tickets')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Raise a support ticket from my dashboard' })
  createMyTicket(@CurrentUser() auth: AuthContext, @Body() dto: CreateMyTicketDto) {
    return this.support.createMyTicket(auth.dbUser, dto);
  }

  @Get('tickets/me')
  @ApiOperation({ summary: 'My support tickets with their status and the resolution note' })
  listMine(@CurrentUser() auth: AuthContext) {
    return this.support.listMine(auth.dbUser.id);
  }
}
