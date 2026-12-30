import { clampPage } from '../../common/http/pagination';
import { Body, Controller, ParseUUIDPipe, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { RunnersService } from './runners.service';
import { ChooseRaceDto, CreateRunnerAppealDto, CreateRunnerDto, RegisterRunnerWithAccountDto } from './dto/create-runner.dto';
import { AllotBibDto, BulkAllotBibsDto, KitCollectedDto, UpdateMedicalDto, UpdateRunnerProfileDto, UpsertResultDto } from './dto/runner-ops.dto';

@ApiTags('Runners')
@ApiBearerAuth()
@Controller('runners')
export class RunnersController {
  constructor(private readonly runnersService: RunnersService) {}

  @Public()
  @Post('register-with-account')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Atomically create account and register as a runner' })
  registerWithAccount(@Body() dto: RegisterRunnerWithAccountDto) {
    return this.runnersService.registerRunnerWithAccount(dto);
  }

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register the signed-in user as a runner (with a race, or with raceLater to choose it from the portal)' })
  registerRunner(@CurrentUser() auth: AuthContext, @Body() dto: CreateRunnerDto) {
    return this.runnersService.registerRunner(auth.dbUser.id, dto);
  }

  // Declared before ":registrationNumber" so "me" is not treated as a registration number.
  @Get('me')
  @ApiOperation({ summary: 'My runner registration, bib, kit status and result' })
  getMine(@CurrentUser() auth: AuthContext, @Query('reg') reg?: string) {
    return this.runnersService.getMine(auth.dbUser.id, reg);
  }

  @Post('me/race')
  @Roles(Role.RUNNER)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Choose my race (runners who registered with "choose my race later"); payment follows' })
  chooseRace(@CurrentUser() auth: AuthContext, @Body() dto: ChooseRaceDto) {
    return this.runnersService.chooseRace(auth.dbUser.id, dto);
  }

  @Get('me/checkout')
  @Roles(Role.RUNNER)
  @ApiOperation({ summary: 'The race I am paying for (?id=, default the latest)' })
  getMyCheckout(@CurrentUser() auth: AuthContext, @Query('id', new ParseUUIDPipe({ optional: true })) id?: string) {
    return this.runnersService.getCheckout(auth.dbUser.id, id);
  }

  @Post('me/revoke-race')
  @Roles(Role.RUNNER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke my chosen race category (even if paid, before kit collection) and return details to draft' })
  revokeRace(@CurrentUser() auth: AuthContext, @Query('reg') reg?: string) {
    return this.runnersService.revokeRace(auth.dbUser.id, reg);
  }

  @Public()
  @Post('appeals')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Submit a late-entry appeal for a closed race category (staged/guest runner)' })
  submitPublicAppeal(@Body() dto: CreateRunnerAppealDto) {
    return this.runnersService.submitLateAppeal(dto);
  }

  @Public()
  @Get('appeals/by-email')
  @ApiOperation({ summary: 'Check late-entry appeals for a staged email address' })
  getAppealsByEmail(@Query('email') email: string) {
    return this.runnersService.getLateAppeals({ email });
  }

  @Post('me/appeals')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Submit a late-entry appeal for a closed race category (signed-in runner)' })
  submitMyAppeal(@CurrentUser() auth: AuthContext, @Body() dto: CreateRunnerAppealDto) {
    return this.runnersService.submitLateAppeal(dto, auth.dbUser.id);
  }

  @Get('me/appeals')
  @ApiOperation({ summary: 'List my late-entry appeals' })
  getMyAppeals(@CurrentUser() auth: AuthContext) {
    return this.runnersService.getLateAppeals({ userId: auth.dbUser.id, email: auth.dbUser.email });
  }

  @Patch('me/medical')
  @ApiOperation({ summary: 'Update my emergency contact and medical details' })
  updateMedical(@CurrentUser() auth: AuthContext, @Body() dto: UpdateMedicalDto) {
    return this.runnersService.updateMedical(auth.dbUser.id, dto);
  }

  @Patch('me/profile')
  @ApiOperation({ summary: 'Update my athlete profile information' })
  updateProfile(@CurrentUser() auth: AuthContext, @Body() dto: UpdateRunnerProfileDto) {
    return this.runnersService.updateProfile(auth.dbUser.id, dto);
  }

  @Get()
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'List all registered runners (staff only)' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  listRunners(@Query('limit') limit = 50, @Query('offset') offset = 0) {
    const page = clampPage(limit, offset);
    return this.runnersService.listRunners(page.limit, page.offset);
  }

  @Post('bibs/bulk-allot')
  @Roles(Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bulk allot bib numbers from CSV/Excel sheet (staff only)' })
  bulkAllotBibs(@CurrentUser() auth: AuthContext, @Body() dto: BulkAllotBibsDto) {
    return this.runnersService.bulkAllotBibs(dto, {
      email: auth.dbUser.email ?? 'admin',
      role: auth.dbUser.role ?? Role.SUPER_ADMIN,
    });
  }

  @Get(':registrationNumber')
  @ApiOperation({ summary: 'Get a registration by number (owner or staff)' })
  getRegistration(@CurrentUser() auth: AuthContext, @Param('registrationNumber') registrationNumber: string) {
    return this.runnersService.getRegistrationByNumber(registrationNumber, {
      id: auth.dbUser.id,
      role: auth.dbUser.role,
    });
  }

  @Patch(':registrationNumber/bib')
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Allot bib number (staff only)' })
  allotBib(@CurrentUser() auth: AuthContext, @Param('registrationNumber') registrationNumber: string, @Body() dto: AllotBibDto) {
    return this.runnersService.allotBib(registrationNumber, dto, {
      email: auth.dbUser.email ?? 'admin',
      role: auth.dbUser.role ?? Role.SUPER_ADMIN,
    });
  }

  @Post(':registrationNumber/kit-collected')
  @Roles(Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark race kit as collected at the expo (staff only)' })
  markKitCollected(@CurrentUser() auth: AuthContext, @Param('registrationNumber') registrationNumber: string, @Body() dto: KitCollectedDto) {
    return this.runnersService.markKitCollected(registrationNumber, dto, {
      email: auth.dbUser.email ?? 'admin',
      role: auth.dbUser.role ?? Role.SUPER_ADMIN,
    });
  }

  @Delete(':registrationNumber/kit-collected')
  @Roles(Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Undo accidental race kit collection mark (staff only)' })
  undoKitCollected(@CurrentUser() auth: AuthContext, @Param('registrationNumber') registrationNumber: string) {
    return this.runnersService.undoKitCollected(registrationNumber, {
      email: auth.dbUser.email ?? 'admin',
      role: auth.dbUser.role ?? Role.SUPER_ADMIN,
    });
  }

  @Put(':registrationNumber/result')
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Publish or correct a timed result with checkpoint splits (staff / timing import)' })
  upsertResult(@Param('registrationNumber') registrationNumber: string, @Body() dto: UpsertResultDto) {
    return this.runnersService.upsertResult(registrationNumber, dto);
  }
}
