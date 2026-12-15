import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { contentActor } from './content-audit';
import { MAX_UPLOAD_BYTES } from './content.util';
import {
  AlbumListQueryDto,
  BibTagsDto,
  ContentStatusDto,
  CreateAlbumDto,
  CreateCommunityPostDto,
  CreatePressReleaseDto,
  CreateVideoLinkDto,
  ItemListQueryDto,
  ReorderDto,
  ResultEntryDto,
  ResultImportDto,
  ResultListQueryDto,
  ResultReleaseDto,
  UpdateAlbumDto,
  UpdateItemDto,
  UpdatePressReleaseDto,
  UploadMetaDto,
} from './dto/content.dto';
import { MediaService, type UploadedFileLike } from './media.service';
import { PressService } from './press.service';
import { ResultsService } from './results.service';

/** One file per request; text fields (title, caption, section, status) may come with it. */
const upload = () => UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 8 } }));
const fileBody = { schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' }, title: { type: 'string' }, caption: { type: 'string' } } } };
/** Uploads are heavy: a generous but bounded rate per admin. */
const UPLOAD_RATE = { default: { limit: 120, ttl: 60_000 } };

/**
 * Staff-only publishing for /results and /media: results, photo albums, videos, press releases and the press kit.
 * Every change is audit-logged. Super Admin only, like the rest of the admin API.
 */
@ApiTags('Admin content')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('admin/content')
export class ContentAdminController {
  constructor(
    private readonly media: MediaService,
    private readonly press: PressService,
    private readonly results: ResultsService,
  ) {}

  // ------------------------------------------------------------------ results

  @Get('results/races')
  @ApiOperation({ summary: 'Every race with its results count and publish state' })
  races() {
    return this.results.races();
  }

  @Get('results/races/:raceId')
  @ApiOperation({ summary: 'One race\'s results (search, filter, page)' })
  listResults(@Param('raceId', ParseUUIDPipe) raceId: string, @Query() query: ResultListQueryDto) {
    return this.results.list(raceId, query);
  }

  @Post('results/races/:raceId/import')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check (dryRun) or import a results sheet for a race, all rows or none' })
  importResults(@CurrentUser() auth: AuthContext, @Param('raceId', ParseUUIDPipe) raceId: string, @Body() dto: ResultImportDto) {
    return this.results.import(raceId, dto, contentActor(auth));
  }

  @Post('results/races/:raceId/ranks')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Work out overall, gender and age-group ranks from the times' })
  recalculateRanks(@CurrentUser() auth: AuthContext, @Param('raceId', ParseUUIDPipe) raceId: string) {
    return this.results.recalculateRanks(raceId, contentActor(auth));
  }

  @Post('results/races/:raceId/release')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Publish or take down a race\'s results' })
  release(@CurrentUser() auth: AuthContext, @Param('raceId', ParseUUIDPipe) raceId: string, @Body() dto: ResultReleaseDto) {
    return this.results.release(raceId, dto, contentActor(auth));
  }

  @Put('results/entries/:registrationNumber')
  @ApiOperation({ summary: 'Add or correct one runner\'s result' })
  upsertResult(@CurrentUser() auth: AuthContext, @Param('registrationNumber') registrationNumber: string, @Body() dto: ResultEntryDto) {
    return this.results.upsertEntry(registrationNumber, dto, contentActor(auth));
  }

  @Delete('results/entries/:registrationNumber')
  @ApiOperation({ summary: 'Delete one runner\'s result' })
  deleteResult(@CurrentUser() auth: AuthContext, @Param('registrationNumber') registrationNumber: string) {
    return this.results.deleteEntry(registrationNumber, contentActor(auth));
  }

  // ------------------------------------------------------------------ albums

  @Get('albums')
  @ApiOperation({ summary: 'All photo albums (drafts included)' })
  albums(@Query() query: AlbumListQueryDto) {
    return this.media.listAlbums(query.section);
  }

  @Post('albums')
  @ApiOperation({ summary: 'Create a photo album (starts as a draft)' })
  createAlbum(@CurrentUser() auth: AuthContext, @Body() dto: CreateAlbumDto) {
    return this.media.createAlbum(dto, contentActor(auth));
  }

  @Get('albums/:id')
  @ApiOperation({ summary: 'One album with all its photos' })
  album(@Param('id', ParseUUIDPipe) id: string) {
    return this.media.getAlbum(id);
  }

  @Patch('albums/:id')
  @ApiOperation({ summary: 'Edit album details, web address or cover' })
  updateAlbum(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAlbumDto) {
    return this.media.updateAlbum(id, dto, contentActor(auth));
  }

  @Post('albums/:id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Publish, hide or return an album to draft' })
  albumStatus(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ContentStatusDto) {
    return this.media.setAlbumStatus(id, dto, contentActor(auth));
  }

  @Delete('albums/:id')
  @ApiOperation({ summary: 'Delete an album and its photos (files too)' })
  deleteAlbum(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.media.deleteAlbum(id, contentActor(auth));
  }

  @Post('albums/:id/photos')
  @Throttle(UPLOAD_RATE)
  @upload()
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  @ApiOperation({ summary: 'Upload one photo to an album (JPEG, PNG or WebP, up to 15 MB; location data removed)' })
  addPhoto(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: UploadedFileLike | undefined, @Body() meta: UploadMetaDto) {
    return this.media.addPhoto(id, file, meta, contentActor(auth));
  }

  @Post('albums/:id/order')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Set the photo order' })
  reorder(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReorderDto) {
    return this.media.reorder(id, dto.itemIds);
  }

  @Post('albums/:id/bib-tags')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Tag photos with bib numbers from a sheet (file name -> bibs)' })
  tagBibs(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: BibTagsDto) {
    return this.media.tagBibs(id, dto, contentActor(auth));
  }

  // ------------------------------------------------------------------ items

  @Patch('items/:id')
  @ApiOperation({ summary: 'Edit a photo, video or file: title, caption, bib numbers, visibility' })
  updateItem(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateItemDto) {
    return this.media.updateItem(id, dto, contentActor(auth));
  }

  @Delete('items/:id')
  @ApiOperation({ summary: 'Delete a photo, video or file (and its stored file)' })
  deleteItem(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.media.deleteItem(id, contentActor(auth));
  }

  @Get('videos')
  @ApiOperation({ summary: 'All videos' })
  videos(@Query() query: ItemListQueryDto) {
    return this.media.listItems('VIDEO', query.section);
  }

  @Post('videos')
  @ApiOperation({ summary: 'Add a YouTube, Vimeo or Cloudflare Stream video' })
  addVideo(@CurrentUser() auth: AuthContext, @Body() dto: CreateVideoLinkDto) {
    return this.media.addVideoLink(dto, contentActor(auth));
  }

  @Post('videos/upload')
  @Throttle(UPLOAD_RATE)
  @upload()
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  @ApiOperation({ summary: 'Upload a short clip (MP4 or WebM, up to 60 MB)' })
  uploadVideo(@CurrentUser() auth: AuthContext, @UploadedFile() file: UploadedFileLike | undefined, @Body() meta: UploadMetaDto) {
    return this.media.uploadVideo(file, meta, contentActor(auth));
  }

  @Get('community')
  @ApiOperation({ summary: 'All community social highlights (YouTube, Instagram, creator photos)' })
  community() {
    return this.media.listCommunity();
  }

  @Post('community')
  @ApiOperation({ summary: 'Add a community YouTube, Instagram, or external image highlight' })
  addCommunity(@CurrentUser() auth: AuthContext, @Body() dto: CreateCommunityPostDto) {
    return this.media.addCommunityLink(dto, contentActor(auth));
  }

  @Post('community/upload')
  @Throttle(UPLOAD_RATE)
  @upload()
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  @ApiOperation({ summary: 'Upload a community photo (JPEG, PNG or WebP)' })
  uploadCommunity(
    @CurrentUser() auth: AuthContext,
    @UploadedFile() file: UploadedFileLike | undefined,
    @Body() meta: UploadMetaDto & { creatorHandle?: string | null },
  ) {
    return this.media.uploadCommunityPhoto(file, meta, contentActor(auth));
  }

  @Get('press-kit')
  @ApiOperation({ summary: 'All press-kit files' })
  pressKit() {
    return this.media.listItems('PRESS_KIT');
  }

  @Post('press-kit')
  @Throttle(UPLOAD_RATE)
  @upload()
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  @ApiOperation({ summary: 'Upload a press-kit file (logo, photo, PDF or ZIP; up to 25 MB)' })
  uploadPressKit(@CurrentUser() auth: AuthContext, @UploadedFile() file: UploadedFileLike | undefined, @Body() meta: UploadMetaDto) {
    return this.media.uploadPressKit(file, meta, contentActor(auth));
  }

  // ------------------------------------------------------------------ press releases

  @Get('press')
  @ApiOperation({ summary: 'All press releases (drafts and scheduled included)' })
  pressList() {
    return this.press.list();
  }

  @Post('press')
  @ApiOperation({ summary: 'Draft a press release' })
  createPress(@CurrentUser() auth: AuthContext, @Body() dto: CreatePressReleaseDto) {
    return this.press.create(dto, contentActor(auth));
  }

  @Get('press/:id')
  @ApiOperation({ summary: 'One press release' })
  getPress(@Param('id', ParseUUIDPipe) id: string) {
    return this.press.get(id);
  }

  @Patch('press/:id')
  @ApiOperation({ summary: 'Edit a press release' })
  updatePress(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePressReleaseDto) {
    return this.press.update(id, dto, contentActor(auth));
  }

  @Post('press/:id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Publish now, schedule, hide or return a press release to draft' })
  pressStatus(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ContentStatusDto) {
    return this.press.setStatus(id, dto, contentActor(auth));
  }

  @Delete('press/:id')
  @ApiOperation({ summary: 'Delete a press release (and its files)' })
  deletePress(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.press.remove(id, contentActor(auth));
  }

  @Post('press/:id/cover')
  @Throttle(UPLOAD_RATE)
  @upload()
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  @ApiOperation({ summary: 'Set the cover image (JPEG, PNG or WebP)' })
  pressCover(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: UploadedFileLike | undefined) {
    return this.press.setCover(id, file, contentActor(auth));
  }

  @Delete('press/:id/cover')
  @ApiOperation({ summary: 'Remove the cover image' })
  removePressCover(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.press.removeCover(id, contentActor(auth));
  }

  @Post('press/:id/attachment')
  @Throttle(UPLOAD_RATE)
  @upload()
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  @ApiOperation({ summary: 'Attach a downloadable file (PDF, ZIP or image)' })
  pressAttachment(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: UploadedFileLike | undefined) {
    return this.press.setAttachment(id, file, contentActor(auth));
  }

  @Delete('press/:id/attachment')
  @ApiOperation({ summary: 'Remove the attached file' })
  removePressAttachment(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.press.removeAttachment(id, contentActor(auth));
  }
}
