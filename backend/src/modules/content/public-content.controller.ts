import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { PublicLeaderboardQueryDto, PublicPageQueryDto, PublicSearchQueryDto, PublicSectionQueryDto } from './dto/content.dto';
import { PublicContentService } from './public-content.service';

/** Published results, photos, videos, press releases and press-kit files for the public website. Read-only. */
@ApiTags('Public content')
@Public()
@Controller('content')
export class PublicContentController {
  constructor(private readonly content: PublicContentService) {}

  @Get('event')
  @ApiOperation({ summary: 'Event name, race day and expo details shown to runners' })
  eventInfo() {
    return this.content.eventInfo();
  }

  @Get('media')
  @ApiOperation({ summary: 'What the /media page shows: latest press, albums, videos' })
  mediaHighlights() {
    return this.content.mediaHighlights();
  }

  @Get('results')
  @ApiOperation({ summary: 'What the /results page shows: published races, race-day albums and videos' })
  resultsHighlights() {
    return this.content.resultsHighlights();
  }

  @Get('albums')
  @ApiOperation({ summary: 'Published photo albums' })
  albums(@Query() query: PublicSectionQueryDto) {
    return this.content.albums(query.section ?? 'EVENT', query.page ?? 1);
  }

  @Get('albums/:slug')
  @ApiOperation({ summary: 'One published album with its photos' })
  album(@Param('slug') slug: string) {
    return this.content.album(slug.slice(0, 100));
  }

  @Get('videos')
  @ApiOperation({ summary: 'Published videos' })
  videos(@Query() query: PublicSectionQueryDto) {
    return this.content.videos(query.section ?? 'EVENT', query.page ?? 1);
  }

  @Get('photos/by-bib/:bib')
  @ApiOperation({ summary: 'Race-day photos tagged with a bib number' })
  photosByBib(@Param('bib') bib: string) {
    return this.content.photosByBib(bib.slice(0, 12));
  }

  @Get('press-kit')
  @ApiOperation({ summary: 'Press-kit downloads' })
  pressKit() {
    return this.content.pressKit();
  }

  @Get('press')
  @ApiOperation({ summary: 'Published press releases' })
  pressList(@Query() query: PublicPageQueryDto) {
    return this.content.pressList(query.page ?? 1);
  }

  @Get('press/:slug')
  @ApiOperation({ summary: 'One published press release' })
  press(@Param('slug') slug: string) {
    return this.content.press(slug.slice(0, 140));
  }

  @Get('results/search')
  @ApiOperation({ summary: 'Find a published result by name or bib' })
  search(@Query() query: PublicSearchQueryDto) {
    return this.content.search(query.q);
  }

  @Get('results/entry/:id')
  @ApiOperation({ summary: 'One runner\'s published result (result page and certificate)' })
  result(@Param('id', ParseUUIDPipe) id: string) {
    return this.content.result(id);
  }

  @Get('results/:distance')
  @ApiOperation({ summary: 'A published race leaderboard' })
  leaderboard(@Param('distance') distance: string, @Query() query: PublicLeaderboardQueryDto) {
    return this.content.leaderboard(distance.slice(0, 32), query);
  }
}
