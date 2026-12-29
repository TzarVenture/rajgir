import { Controller, Delete, Get, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { displayName } from '../users/users.service';
import { ConnectionsService } from './connections.service';
import { ConnectionPageDto, SearchRunnersDto } from './dto/connections.dto';

const perMinute = (limit: number) => ({ default: { limit, ttl: 60_000 } });
const person = (auth: AuthContext) => ({ id: auth.dbUser.id, name: displayName(auth.dbUser) || 'A runner' });

/** Runners connecting with each other. Runner accounts only. */
@ApiTags('Connections')
@ApiBearerAuth()
@Roles(Role.RUNNER)
@Controller('connections')
export class ConnectionsController {
  constructor(private readonly connections: ConnectionsService) {}

  @Get('summary')
  @ApiOperation({ summary: 'How many connections and waiting requests I have' })
  summary(@CurrentUser() auth: AuthContext) {
    return this.connections.summary(auth.dbUser.id);
  }

  @Get('search')
  @Throttle(perMinute(40))
  @ApiOperation({ summary: 'Find runners by name' })
  search(@CurrentUser() auth: AuthContext, @Query() query: SearchRunnersDto) {
    return this.connections.search(auth.dbUser.id, query.q);
  }

  @Get('suggestions')
  @ApiOperation({ summary: 'Runners from my communities I am not connected with yet' })
  suggestions(@CurrentUser() auth: AuthContext) {
    return this.connections.suggestions(auth.dbUser.id);
  }

  @Get('connections')
  connected(@CurrentUser() auth: AuthContext, @Query() query: ConnectionPageDto) {
    return this.connections.list(auth.dbUser.id, 'connections', query.cursor);
  }

  @Get('requests')
  @ApiOperation({ summary: 'Connection requests waiting for my answer' })
  requests(@CurrentUser() auth: AuthContext, @Query() query: ConnectionPageDto) {
    return this.connections.list(auth.dbUser.id, 'requests', query.cursor);
  }

  @Get('sent')
  @ApiOperation({ summary: 'Connection requests I sent that are not answered yet' })
  sent(@CurrentUser() auth: AuthContext, @Query() query: ConnectionPageDto) {
    return this.connections.list(auth.dbUser.id, 'sent', query.cursor);
  }

  @Get('blocked')
  blocked(@CurrentUser() auth: AuthContext) {
    return this.connections.blocked(auth.dbUser.id);
  }

  @Put('requests/:userId')
  @ApiOperation({ summary: 'Accept a connection request' })
  accept(@CurrentUser() auth: AuthContext, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.connections.accept(person(auth), userId);
  }

  @Delete('requests/:userId')
  @ApiOperation({ summary: 'Decline a connection request (the other runner is not told)' })
  decline(@CurrentUser() auth: AuthContext, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.connections.decline(auth.dbUser.id, userId);
  }

  @Put(':userId')
  @Throttle(perMinute(20))
  @ApiOperation({ summary: 'Ask to connect with a runner' })
  connect(@CurrentUser() auth: AuthContext, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.connections.connect(person(auth), userId);
  }

  @Delete(':userId')
  @ApiOperation({ summary: 'Cancel a request or disconnect' })
  disconnect(@CurrentUser() auth: AuthContext, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.connections.disconnect(auth.dbUser.id, userId);
  }

  @Put(':userId/block')
  @Throttle(perMinute(20))
  @ApiOperation({ summary: 'Block a person (also in chat); removes the connection' })
  block(@CurrentUser() auth: AuthContext, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.connections.block(auth.dbUser.id, userId);
  }

  @Delete(':userId/block')
  unblock(@CurrentUser() auth: AuthContext, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.connections.unblock(auth.dbUser.id, userId);
  }
}
