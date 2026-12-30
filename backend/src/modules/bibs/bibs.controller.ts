import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { BibsService, type BibActor } from './bibs.service';
import { BulkBibUploadDto, CreateBibDto, ListBibsQueryDto, UpdateBibDto } from './dto/bibs.dto';

const actorOf = (auth: AuthContext): BibActor => ({
  email: auth.dbUser.email ?? 'admin',
  role: auth.dbUser.role ?? Role.SUPER_ADMIN,
});

/** Staff-only dedicated Bib & RFID management API (single source of truth). */
@ApiTags('Bibs')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('admin/bibs')
export class BibsController {
  constructor(private readonly bibs: BibsService) {}

  @Get()
  @ApiOperation({ summary: 'List bibs with search, status/race filters, paging and summary counts' })
  list(@Query() query: ListBibsQueryDto) {
    return this.bibs.list(query);
  }

  @Get('runners')
  @ApiOperation({ summary: 'List runners grouped by paid, unpaid, registered, and unregistered status' })
  listRunners(@Query('bucket') bucket?: string, @Query('q') q?: string) {
    return this.bibs.listRunnersByStatus({ bucket, q });
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a 4–6 digit numeric bib (grouped by race) and optionally assign it to a paid runner' })
  create(@CurrentUser() auth: AuthContext, @Body() dto: CreateBibDto) {
    return this.bibs.create(dto, actorOf(auth));
  }

  @Get('auto-allocate-preview')
  @ApiOperation({ summary: 'Preview proposed sequential bib assignments ordered by race and expected finish time' })
  autoAllocatePreview() {
    return this.bibs.previewAutoAllocate();
  }

  @Get('export')
  @ApiOperation({ summary: 'Export active bibs as CSV for the bib printer or timing company' })
  exportCsv(@Query('format') format?: string) {
    return this.bibs.exportCsv(format === 'timing' ? 'timing' : 'printer');
  }

  @Post('auto-allocate-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Auto-allocate sequential numeric bibs (grouped by race) to all paid runners missing one' })
  autoAllocateAll(@CurrentUser() auth: AuthContext) {
    return this.bibs.autoAllocateAllMissing(actorOf(auth));
  }

  @Post('auto-allocate/:registrationNumber')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Auto-allocate (or re-issue) a sequential numeric bib for one paid runner' })
  autoAllocateOne(@CurrentUser() auth: AuthContext, @Param('registrationNumber') registrationNumber: string) {
    return this.bibs.autoAllocateOne(registrationNumber, actorOf(auth));
  }

  @Post('bulk-upload')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bulk assign manual 4–6 digit numeric bib numbers (and optional RFID tags) from CSV/JSON' })
  bulkUpload(@CurrentUser() auth: AuthContext, @Body() dto: BulkBibUploadDto) {
    return this.bibs.bulkUpload(dto, actorOf(auth));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a bib number, RFID tag, status, notes, or assigned runner' })
  update(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBibDto) {
    return this.bibs.update(id, dto, actorOf(auth));
  }

  @Delete('by-registration/:registrationNumber')
  @ApiOperation({ summary: 'Remove the active bib assigned to a runner by registration number' })
  removeByRegistration(@CurrentUser() auth: AuthContext, @Param('registrationNumber') registrationNumber: string) {
    return this.bibs.removeByRegistration(registrationNumber, actorOf(auth));
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a bib and unassign it from the runner if active' })
  remove(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.bibs.remove(id, actorOf(auth));
  }
}
