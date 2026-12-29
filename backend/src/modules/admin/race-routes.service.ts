import { randomUUID } from 'crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminActor, AdminService } from './admin.service';
import { SaveRaceRouteDto } from './dto/race-route.dto';
import {
  LatLng,
  MAX_ROUTE_METRES,
  MIN_ROUTE_METRES,
  RoutePoint,
  RoutePointType,
  courseKind,
  fitRoute,
  googleMapsUrl,
  isLatLng,
  metresAlong,
  pathLength,
  readPath,
  readPoints,
  round6,
} from './race-route.util';

/** A point further than this from the course is almost certainly a mistake (wrong coordinates). */
const MAX_POINT_OFFSET_M = 1000;

const ROUTE_SELECT = {
  id: true,
  distance: true,
  title: true,
  imageUrl: true,
  routePath: true,
  routeDistanceM: true,
  routeKind: true,
  routePoints: true,
  routeFileName: true,
  routeUpdatedAt: true,
} satisfies Prisma.EventCategoryConfigSelect;

type RouteRow = Prisma.EventCategoryConfigGetPayload<{ select: typeof ROUTE_SELECT }>;

/** Race course maps: staff upload a GPX route per race category and mark points on it; the website shows the map. */
@Injectable()
export class RaceRoutesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly admin: AdminService,
  ) {}

  private static view(row: RouteRow) {
    const path = readPath(row.routePath);
    return {
      categoryId: row.id,
      distance: row.distance,
      title: row.title,
      fallbackImageUrl: row.imageUrl ?? null,
      path,
      distanceM: path ? row.routeDistanceM : null,
      kind: path ? row.routeKind : null,
      points: path ? readPoints(row.routePoints) : [],
      fileName: row.routeFileName ?? null,
      updatedAt: row.routeUpdatedAt?.toISOString() ?? null,
      googleMapsUrl: path ? googleMapsUrl(path) : null,
    };
  }

  /** Staff editor: one category's route (or an empty one). */
  async get(id: string) {
    const row = await this.prisma.eventCategoryConfig.findUnique({ where: { id }, select: ROUTE_SELECT });
    if (!row) throw new NotFoundException('Race category not found.');
    return RaceRoutesService.view(row);
  }

  /** Website: the routes of every open race that has one, longest race first. */
  async publicRoutes() {
    const rows = await this.prisma.eventCategoryConfig.findMany({
      where: { isActive: true, routePath: { not: Prisma.DbNull } },
      select: ROUTE_SELECT,
    });
    return rows
      .map((r) => RaceRoutesService.view(r))
      .filter((r) => r.path)
      .map(({ fileName: _f, ...r }) => r)
      .sort((a, b) => parseFloat(b.distance) - parseFloat(a.distance));
  }

  private static cleanPath(raw: unknown[]): LatLng[] {
    const bad = raw.findIndex((p) => !isLatLng(p));
    if (bad !== -1) throw new BadRequestException(`Point ${bad + 1} of the route is not a valid latitude/longitude.`);
    const path = fitRoute(raw as LatLng[]);
    if (path.length < 2) throw new BadRequestException('The route needs at least two different points.');
    const metres = pathLength(path);
    if (metres < MIN_ROUTE_METRES) throw new BadRequestException('The route is shorter than 500 m. Check that you chose the right file.');
    if (metres > MAX_ROUTE_METRES) throw new BadRequestException('The route is longer than 120 km. Check that you chose the right file.');
    return path;
  }

  private static placePoints(path: LatLng[], input: Array<{ id?: string; type: string; name: string; lat: number; lng: number }>): RoutePoint[] {
    const seen = new Set<string>();
    return input
      .map((p, i) => {
        const name = p.name.trim().replace(/\s+/g, ' ').slice(0, 80);
        if (!name) throw new BadRequestException(`Point ${i + 1} needs a name.`);
        const { metres, offsetM } = metresAlong(path, [p.lat, p.lng]);
        if (offsetM > MAX_POINT_OFFSET_M) {
          throw new BadRequestException(`"${name}" is ${(offsetM / 1000).toFixed(1)} km from the course. Put it on or near the route.`);
        }
        let id = p.id && /^[\w-]{1,40}$/.test(p.id) ? p.id : randomUUID();
        if (seen.has(id)) id = randomUUID();
        seen.add(id);
        return { id, type: p.type as RoutePointType, name, lat: round6(p.lat), lng: round6(p.lng), km: Math.round(metres / 10) / 100 };
      })
      .sort((a, b) => a.km - b.km);
  }

  async save(id: string, dto: SaveRaceRouteDto, actor: AdminActor) {
    if (dto.path === undefined && dto.points === undefined) throw new BadRequestException('Send a route, points, or both.');
    const current = await this.prisma.eventCategoryConfig.findUnique({ where: { id }, select: ROUTE_SELECT });
    if (!current) throw new NotFoundException('Race category not found.');
    if (dto.version !== undefined) {
      const was = current.routeUpdatedAt?.toISOString() ?? null;
      if ((dto.version ?? null) !== was) throw new ConflictException('Someone else changed this route after you opened it. Reload to see the latest version.');
    }

    const path = dto.path !== undefined ? RaceRoutesService.cleanPath(dto.path) : readPath(current.routePath);
    if (!path) throw new BadRequestException('Upload the route (GPX file) before adding points.');
    // New points as sent; otherwise the current ones re-placed on the (possibly new) path, dropping any now far away.
    const points =
      dto.points !== undefined
        ? RaceRoutesService.placePoints(path, dto.points)
        : readPoints(current.routePoints)
            .filter((p) => metresAlong(path, [p.lat, p.lng]).offsetM <= MAX_POINT_OFFSET_M)
            .map((p) => ({ ...p, km: Math.round(metresAlong(path, [p.lat, p.lng]).metres / 10) / 100 }))
            .sort((a, b) => a.km - b.km);

    // Strictly newer than the last save, so the version check always sees a change.
    const now = new Date();
    const prev = current.routeUpdatedAt?.getTime() ?? 0;
    const stamp = new Date(Math.max(now.getTime(), prev + 1));
    const where: Prisma.EventCategoryConfigWhereInput = { id, routeUpdatedAt: current.routeUpdatedAt ?? null };
    const data: Prisma.EventCategoryConfigUpdateManyMutationInput = {
      routePoints: points as unknown as Prisma.InputJsonValue,
      routeUpdatedAt: stamp,
      ...(dto.path !== undefined
        ? {
            routePath: path as unknown as Prisma.InputJsonValue,
            routeDistanceM: Math.round(pathLength(path)),
            routeKind: courseKind(path),
            routeFileName: dto.fileName?.trim().slice(0, 160) || null,
          }
        : {}),
    };
    const res = await this.prisma.eventCategoryConfig.updateMany({ where, data });
    if (res.count === 0) throw new ConflictException('Someone else changed this route at the same time. Reload to see the latest version.');

    const fresh = await this.get(id);
    await this.admin.recordAuditLog(
      actor,
      dto.path !== undefined ? 'UPLOAD_RACE_ROUTE' : 'UPDATE_RACE_ROUTE_POINTS',
      'EVENT',
      dto.path !== undefined
        ? `${current.distance}: route ${fresh.fileName ? `"${fresh.fileName}" ` : ''}uploaded (${((fresh.distanceM ?? 0) / 1000).toFixed(2)} km, ${fresh.kind}, ${points.length} points)`
        : `${current.distance}: route points updated (${points.length})`,
      id,
    );
    return fresh;
  }

  /** Removes the route and its points; the website falls back to the category image. */
  async remove(id: string, actor: AdminActor) {
    const current = await this.prisma.eventCategoryConfig.findUnique({ where: { id }, select: { id: true, distance: true, routePath: true } });
    if (!current) throw new NotFoundException('Race category not found.');
    await this.prisma.eventCategoryConfig.update({
      where: { id },
      data: { routePath: Prisma.DbNull, routeDistanceM: null, routeKind: null, routePoints: [], routeFileName: null, routeUpdatedAt: new Date() },
    });
    await this.admin.recordAuditLog(actor, 'REMOVE_RACE_ROUTE', 'EVENT', `${current.distance}: route map removed (fallback image shown)`, id);
    return { success: true };
  }
}
