import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { MAX_UPLOAD_BYTES } from '../content/content.util';
import { CreateStatusDto, ReportStatusDto, UpdateStatusDto } from './dto/statuses.dto';
import { StatusesService } from './statuses.service';

const perMinute = (limit: number) => ({ default: { limit, ttl: 60_000 } });

/** 24-hour statuses. Runner accounts only; who sees what is decided in the service. */
@ApiTags('Statuses')
@ApiBearerAuth()
@Roles(Role.RUNNER)
@Controller('statuses')
export class StatusesController {
  constructor(private readonly statuses: StatusesService) {}

  @Get()
  @ApiOperation({ summary: 'My statuses and those of my connections' })
  list(@CurrentUser() auth: AuthContext) {
    return this.statuses.list(auth.dbUser.id);
  }

  @Post()
  @Throttle(perMinute(10))
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({ summary: 'Share text, or one photo or video with a caption, for 24 hours' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 6 } }))
  create(@CurrentUser() auth: AuthContext, @Body() dto: CreateStatusDto, @UploadedFile() file?: { buffer?: Buffer }) {
    return this.statuses.create(auth.dbUser.id, dto, file);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit the text or colour of my status' })
  update(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStatusDto) {
    return this.statuses.update(auth.dbUser.id, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete my status now' })
  remove(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.statuses.remove(auth.dbUser.id, id);
  }

  @Put(':id/view')
  @Throttle(perMinute(240))
  @ApiOperation({ summary: 'Mark a status as seen' })
  view(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.statuses.markSeen(auth.dbUser.id, id);
  }

  @Get(':id/viewers')
  @ApiOperation({ summary: 'Who has seen my status' })
  viewers(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.statuses.viewers(auth.dbUser.id, id);
  }

  @Post(':id/report')
  @HttpCode(HttpStatus.OK)
  @Throttle(perMinute(10))
  report(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReportStatusDto) {
    return this.statuses.report(auth.dbUser.id, id, dto);
  }
}
