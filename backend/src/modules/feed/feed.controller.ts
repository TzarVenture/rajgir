import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/guards/roles.guard';
import { MAX_UPLOAD_BYTES } from '../content/content.util';
import { ApprovedInfluencerGuard } from '../influencers/approved-influencer.guard';
import { displayName } from '../users/users.service';
import { CreateCommentDto, CreatePostDto, CursorQueryDto, FeedQueryDto, ReportPostDto, UpdatePostDto, UploadFeedMediaDto } from './dto/feed.dto';
import { FeedMediaService } from './feed-media.service';
import { FeedService } from './feed.service';

const perMinute = (limit: number) => ({ default: { limit, ttl: 60_000 } });
const viewer = (auth: AuthContext) => ({ id: auth.dbUser.id, role: auth.dbUser.role });

/** The member feed. Signed-in members only; publishing needs an influencer profile approved by staff. */
@ApiTags('Feed')
@ApiBearerAuth()
@Controller('feed')
export class FeedController {
  constructor(
    private readonly feed: FeedService,
    private readonly media: FeedMediaService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Posts, newest first (cursor pages; filter=saved|mine)' })
  list(@CurrentUser() auth: AuthContext, @Query() query: FeedQueryDto) {
    return this.feed.list(viewer(auth), query);
  }

  @Post()
  @Roles(Role.INFLUENCER)
  @UseGuards(ApprovedInfluencerGuard)
  @Throttle(perMinute(10))
  @ApiOperation({ summary: 'Publish a post (influencers)' })
  create(@CurrentUser() auth: AuthContext, @Body() dto: CreatePostDto) {
    return this.feed.create(viewer(auth), dto);
  }

  @Post('media')
  @Roles(Role.INFLUENCER)
  @UseGuards(ApprovedInfluencerGuard)
  @Throttle(perMinute(30))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a photo or video for a post being written (influencers)' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 4 } }))
  upload(@CurrentUser() auth: AuthContext, @UploadedFile() file: { buffer?: Buffer } | undefined, @Body() dto: UploadFeedMediaDto) {
    return this.media.upload(auth.dbUser.id, file, dto);
  }

  @Delete('media/:id')
  @Roles(Role.INFLUENCER)
  @ApiOperation({ summary: 'Remove an uploaded file that is not on a post' })
  discard(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.media.discard(auth.dbUser.id, id);
  }

  @Delete('comments/:commentId')
  @ApiOperation({ summary: 'Delete a comment (writer, post author or super admin)' })
  deleteComment(@CurrentUser() auth: AuthContext, @Param('commentId', ParseUUIDPipe) commentId: string) {
    return this.feed.deleteComment(viewer(auth), commentId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One post' })
  get(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.feed.get(viewer(auth), id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit the text of your post' })
  update(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePostDto) {
    return this.feed.update(viewer(auth), id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a post (author or super admin)' })
  remove(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.feed.remove(viewer(auth), id);
  }

  @Put(':id/like')
  like(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.feed.setLike(viewer(auth), id, true);
  }

  @Delete(':id/like')
  unlike(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.feed.setLike(viewer(auth), id, false);
  }

  @Put(':id/save')
  save(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.feed.setSave(viewer(auth), id, true);
  }

  @Delete(':id/save')
  unsave(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.feed.setSave(viewer(auth), id, false);
  }

  @Post(':id/share')
  @HttpCode(HttpStatus.OK)
  share(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.feed.share(viewer(auth), id);
  }

  @Get(':id/comments')
  comments(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Query() query: CursorQueryDto) {
    return this.feed.comments(viewer(auth), id, null, query.cursor);
  }

  @Get(':id/comments/:commentId/replies')
  replies(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Query() query: CursorQueryDto,
  ) {
    return this.feed.comments(viewer(auth), id, commentId, query.cursor);
  }

  @Post(':id/comments')
  @Throttle(perMinute(20))
  comment(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateCommentDto) {
    return this.feed.addComment({ ...viewer(auth), name: displayName(auth.dbUser) || 'Someone' }, id, dto);
  }

  @Post(':id/report')
  @HttpCode(HttpStatus.OK)
  @Throttle(perMinute(10))
  report(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReportPostDto) {
    return this.feed.report(viewer(auth), id, dto);
  }
}
